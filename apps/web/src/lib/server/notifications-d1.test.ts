import { Miniflare } from "miniflare";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createNotificationChannel,
  createNotificationRule,
  deleteNotificationChannel,
  loadNotificationPanel,
  updateNotificationChannel,
} from "./notifications.js";

const KEY = "24".repeat(32);
let miniflare: Miniflare;
let database: D1Database;

beforeAll(async () => {
  miniflare = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    compatibilityDate: "2026-07-15",
    d1Databases: { CONTROL_DB: "notification-management" },
  });
  database = await miniflare.getD1Database("CONTROL_DB");
  await database.batch([
    database.prepare(`CREATE TABLE workspaces (
      id TEXT PRIMARY KEY, telemetry_pk INTEGER NOT NULL, slug TEXT NOT NULL, name TEXT NOT NULL,
      default_dashboard_id TEXT, default_sampling_interval_seconds INTEGER NOT NULL,
      deleted_at INTEGER
    )`),
    database.prepare(`CREATE TABLE memberships (
      workspace_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL,
      status TEXT NOT NULL, PRIMARY KEY (workspace_id, user_id)
    )`),
    database.prepare(`CREATE TABLE machines (
      id TEXT PRIMARY KEY, telemetry_pk INTEGER NOT NULL, workspace_id TEXT NOT NULL,
      name TEXT NOT NULL, deleted_at INTEGER
    )`),
    database.prepare(`CREATE TABLE services (
      id TEXT PRIMARY KEY, telemetry_pk INTEGER NOT NULL, workspace_id TEXT NOT NULL,
      name TEXT NOT NULL, deleted_at INTEGER
    )`),
    database.prepare(`CREATE TABLE notification_channels (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, name TEXT NOT NULL, provider TEXT NOT NULL,
      config_ciphertext BLOB NOT NULL, config_nonce BLOB NOT NULL, wrapping_key_id TEXT NOT NULL,
      config_summary_json TEXT NOT NULL, enabled INTEGER NOT NULL, created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    )`),
    database.prepare(`CREATE TABLE notification_rules (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, resource_type TEXT NOT NULL,
      resource_id TEXT NOT NULL, dimension TEXT NOT NULL,
      channel_id TEXT NOT NULL REFERENCES notification_channels (id) ON DELETE CASCADE,
      enabled INTEGER NOT NULL, created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
      UNIQUE (channel_id, resource_type, resource_id, dimension)
    )`),
    database.prepare(`CREATE TABLE audit_logs (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, actor_user_id TEXT,
      action TEXT NOT NULL, resource_type TEXT NOT NULL, resource_id TEXT NOT NULL,
      before_digest TEXT, after_digest TEXT, metadata_json TEXT NOT NULL, created_at INTEGER NOT NULL
    )`),
    database.prepare(`INSERT INTO workspaces VALUES (
      'workspace-1', 10, 'operations', 'Operations', 'dashboard-1', 10, NULL
    )`),
    database.prepare(
      `INSERT INTO memberships VALUES ('workspace-1', 'admin-1', 'admin', 'active')`,
    ),
    database.prepare(
      `INSERT INTO machines VALUES ('machine-1', 20, 'workspace-1', 'edge-01', NULL)`,
    ),
  ]);
});

afterAll(async () => {
  await miniflare.dispose();
});

describe("notification management persistence", () => {
  it("does not echo AlphaPush tokens to the management panel", async () => {
    const id = await createNotificationChannel(database, "operations", "admin-1", KEY, {
      name: "Push",
      provider: "alphapush",
      config: {
        endpoint: "https://push.example.org",
        pushToken: "secret-token",
        group: "Operations",
      },
    });
    const panel = await loadNotificationPanel(database, "operations", "admin-1");
    expect(panel.channels[0]).toMatchObject({
      provider: "alphapush",
      summary: { endpointHost: "push.example.org", group: "Operations" },
    });
    expect(JSON.stringify(panel)).not.toContain("secret-token");
    await deleteNotificationChannel(database, "operations", "admin-1", id);
  });
  it("creates, reads, updates, routes, and deletes write-only channels", async () => {
    const channelId = await createNotificationChannel(database, "operations", "admin-1", KEY, {
      name: "Operations Slack",
      provider: "slack",
      config: { webhookUrl: "https://hooks.slack.com/services/T/B/secret" },
    });
    let panel = await loadNotificationPanel(database, "operations", "admin-1");
    expect(panel.channels).toEqual([
      expect.objectContaining({
        id: channelId,
        name: "Operations Slack",
        provider: "slack",
        summary: { webhookHost: "hooks.slack.com" },
        enabled: true,
      }),
    ]);
    expect(JSON.stringify(panel)).not.toContain("secret");
    expect(panel.rules).toEqual([]);
    await expect(
      createNotificationRule(database, "operations", "admin-1", {
        resourceType: "machine",
        resourceId: "machine-1",
        dimension: "" as "availability",
        channelId,
      }),
    ).rejects.toMatchObject({ status: 400 });

    await createNotificationRule(database, "operations", "admin-1", {
      resourceType: "machine",
      resourceId: "machine-1",
      dimension: "availability",
      channelId,
    });
    panel = await loadNotificationPanel(database, "operations", "admin-1");
    expect(panel.rules).toEqual([
      expect.objectContaining({
        resourceName: "edge-01",
        dimension: "availability",
        channelName: "Operations Slack",
      }),
    ]);

    await updateNotificationChannel(database, "operations", "admin-1", {
      channelId,
      name: "Primary Slack",
      enabled: false,
    });
    panel = await loadNotificationPanel(database, "operations", "admin-1");
    expect(panel.channels[0]).toMatchObject({ name: "Primary Slack", enabled: false });

    await deleteNotificationChannel(database, "operations", "admin-1", channelId);
    panel = await loadNotificationPanel(database, "operations", "admin-1");
    expect(panel.channels).toEqual([]);
    expect(panel.rules).toEqual([]);
  });

  it("rejects service resource rules, returns the persisted rule ID on conflict, and permits conflict updates at the 1000-rule limit", async () => {
    await database
      .prepare(`INSERT INTO services VALUES ('service-1', 30, 'workspace-1', 'Public API', NULL)`)
      .run();
    const channelId = await createNotificationChannel(database, "operations", "admin-1", KEY, {
      name: "Primary Discord",
      provider: "discord",
      config: { webhookUrl: "https://discord.com/api/webhooks/123/secret" },
    });

    await expect(
      createNotificationRule(database, "operations", "admin-1", {
        resourceType: "service",
        resourceId: "service-1",
        dimension: "resource",
        channelId,
      }),
    ).rejects.toMatchObject({ status: 400 });

    const originalRuleId = await createNotificationRule(database, "operations", "admin-1", {
      resourceType: "machine",
      resourceId: "machine-1",
      dimension: "availability",
      channelId,
    });
    await database
      .prepare(`UPDATE notification_rules SET enabled = 0 WHERE id = ?`)
      .bind(originalRuleId)
      .run();

    await database.batch([
      database.prepare(
        `WITH RECURSIVE sequence(value) AS (
           VALUES (2) UNION ALL SELECT value + 1 FROM sequence WHERE value < 1000
         )
         INSERT INTO machines (id, telemetry_pk, workspace_id, name, deleted_at)
         SELECT printf('machine-%04d', value), 1000 + value, 'workspace-1',
                printf('edge-%04d', value), NULL
         FROM sequence`,
      ),
      database
        .prepare(
          `WITH RECURSIVE sequence(value) AS (
             VALUES (2) UNION ALL SELECT value + 1 FROM sequence WHERE value < 1000
           )
           INSERT INTO notification_rules
             (id, workspace_id, resource_type, resource_id, dimension, channel_id,
              enabled, created_by, created_at, updated_at)
           SELECT printf('rule-%04d', value), 'workspace-1', 'machine',
                  printf('machine-%04d', value), 'availability', ?, 1, 'admin-1', 1, 1
           FROM sequence`,
        )
        .bind(channelId),
    ]);

    const conflictRuleId = await createNotificationRule(database, "operations", "admin-1", {
      resourceType: "machine",
      resourceId: "machine-1",
      dimension: "availability",
      channelId,
    });
    expect(conflictRuleId).toBe(originalRuleId);
    await expect(
      database
        .prepare(`SELECT enabled FROM notification_rules WHERE id = ?`)
        .bind(originalRuleId)
        .first(),
    ).resolves.toEqual({ enabled: 1 });
    await expect(
      database
        .prepare(
          `SELECT resource_id FROM audit_logs
           WHERE action = 'notification_rule.create'
           ORDER BY rowid DESC LIMIT 1`,
        )
        .first(),
    ).resolves.toEqual({ resource_id: originalRuleId });

    await expect(
      createNotificationRule(database, "operations", "admin-1", {
        resourceType: "service",
        resourceId: "service-1",
        dimension: "availability",
        channelId,
      }),
    ).rejects.toMatchObject({ status: 409 });

    const panel = await loadNotificationPanel(database, "operations", "admin-1");
    expect(panel.resources).toHaveLength(700);
    expect(panel.rules).toHaveLength(1000);
    const second = await loadNotificationPanel(database, "operations", "admin-1", {
      cursor: panel.pagination.nextCursor,
    });
    expect(second.resources).toHaveLength(301);
    expect(second.pagination.nextCursor).toBeNull();
    const match = await loadNotificationPanel(database, "operations", "admin-1", {
      query: "EDGE-1000",
    });
    expect(match.resources.map((row) => row.id)).toEqual(["machine-1000"]);
  });
});
