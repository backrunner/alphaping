import { Miniflare } from "miniflare";
import { describe, expect, it } from "vitest";

import { appendIncidentUpdate, createIncident } from "./incident-management.js";

const unreachableDatabase = new Proxy(
  {},
  {
    get() {
      throw new Error("invalid incident input reached D1");
    },
  },
) as D1Database;

const validInput = {
  title: "API outage",
  summary: "The public API is unavailable.",
  severity: "major" as const,
  serviceIds: ["service-1"],
  impact: "down" as const,
  startsAt: Date.now(),
};

describe("incident input validation", () => {
  it("rejects more than 20 affected services before accessing D1", async () => {
    await expect(
      createIncident(unreachableDatabase, "operations", "user-1", {
        ...validInput,
        serviceIds: Array.from({ length: 21 }, (_, index) => `service-${index}`),
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("rejects fractional timestamps before accessing D1", async () => {
    await expect(
      createIncident(unreachableDatabase, "operations", "user-1", {
        ...validInput,
        startsAt: Date.now() + 0.5,
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("ignores soft-deleted affected services during inherited incident updates", async () => {
    const miniflare = new Miniflare({
      compatibilityDate: "2026-07-17",
      d1Databases: { CONTROL_DB: "incident-management-d1" },
      modules: true,
      script: "export default { fetch() { return new Response('ok'); } }",
    });
    try {
      const db = await miniflare.getD1Database("CONTROL_DB");
      await db.batch([
        db.prepare(
          `CREATE TABLE workspaces (
            id TEXT PRIMARY KEY, telemetry_pk INTEGER NOT NULL, slug TEXT NOT NULL,
            default_dashboard_id TEXT NOT NULL, default_sampling_interval_seconds INTEGER NOT NULL,
            deleted_at INTEGER
          )`,
        ),
        db.prepare(
          `CREATE TABLE memberships (
            workspace_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL, status TEXT NOT NULL
          )`,
        ),
        db.prepare(
          `CREATE TABLE resource_grants (
            workspace_id TEXT NOT NULL, subject_user_id TEXT NOT NULL, resource_type TEXT NOT NULL,
            resource_id TEXT NOT NULL, capability TEXT NOT NULL, effect TEXT NOT NULL
          )`,
        ),
        db.prepare(
          `CREATE TABLE services (
            id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, deleted_at INTEGER
          )`,
        ),
        db.prepare(
          `CREATE TABLE incidents (
            id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, state TEXT NOT NULL,
            resolved_at INTEGER, updated_at INTEGER NOT NULL, deleted_at INTEGER
          )`,
        ),
        db.prepare(
          `CREATE TABLE incident_resources (
            incident_id TEXT NOT NULL, resource_type TEXT NOT NULL, resource_id TEXT NOT NULL, impact TEXT NOT NULL
          )`,
        ),
        db.prepare(
          `CREATE TABLE incident_updates (
            id TEXT PRIMARY KEY, incident_id TEXT NOT NULL, state TEXT NOT NULL, body TEXT NOT NULL,
            published_at INTEGER NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL
          )`,
        ),
        db.prepare(
          `INSERT INTO workspaces VALUES ('workspace-1', 1, 'operations', 'dash-1', 10, NULL)`,
        ),
        db.prepare(
          `INSERT INTO memberships VALUES ('workspace-1', 'member-1', 'member', 'active')`,
        ),
        db.prepare(
          `INSERT INTO services VALUES
            ('service-active', 'workspace-1', NULL),
            ('service-deleted', 'workspace-1', 100)`,
        ),
        db.prepare(
          `INSERT INTO resource_grants VALUES
            ('workspace-1', 'member-1', 'service', 'service-active', 'manage', 'allow')`,
        ),
        db.prepare(
          `INSERT INTO incidents VALUES ('incident-1', 'workspace-1', 'investigating', NULL, 1, NULL)`,
        ),
        db.prepare(
          `INSERT INTO incident_resources VALUES
            ('incident-1', 'service', 'service-active', 'down'),
            ('incident-1', 'service', 'service-deleted', 'down')`,
        ),
      ]);

      await expect(
        appendIncidentUpdate(db, "operations", "member-1", "incident-1", {
          state: "monitoring",
          body: "Active service recovered; deleted service ignored.",
        }),
      ).resolves.toBeUndefined();

      await db.prepare(`UPDATE services SET deleted_at = 200 WHERE id = 'service-active'`).run();
      await expect(
        appendIncidentUpdate(db, "operations", "member-1", "incident-1", {
          state: "resolved",
          body: "Should require direct incident grant once all services are deleted.",
        }),
      ).rejects.toMatchObject({ status: 404 });
    } finally {
      await miniflare.dispose();
    }
  });
});
