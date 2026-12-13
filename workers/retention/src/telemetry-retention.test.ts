import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import {
  cleanStateEvents,
  cleanTelemetryTarget,
  DAY_MS,
  MACHINE_RAW_TARGET,
  type RetentionPolicyRow,
} from "./telemetry-retention";

const policy: RetentionPolicyRow = {
  workspace_id: "workspace-1",
  workspace_pk: 1,
  workspace_deleted_at: null,
  workspace_purge_started_at: null,
  raw_days: 1,
  rollup_5m_days: 7,
  rollup_1h_days: 30,
  event_days: 30,
  audit_log_days: 365,
  expired_announcement_grace_days: 7,
  soft_delete_grace_days: 7,
};

beforeEach(async () => {
  await env.CONTROL_DB.batch([
    env.CONTROL_DB.prepare("DROP TABLE IF EXISTS machines"),
    env.CONTROL_DB.prepare("DROP TABLE IF EXISTS services"),
    env.CONTROL_DB.prepare("DROP TABLE IF EXISTS workspaces"),
    env.CONTROL_DB.prepare(
      "CREATE TABLE workspaces (id TEXT PRIMARY KEY, telemetry_pk INTEGER NOT NULL)",
    ),
    env.CONTROL_DB.prepare(
      "CREATE TABLE machines (telemetry_pk INTEGER PRIMARY KEY, workspace_id TEXT NOT NULL)",
    ),
    env.CONTROL_DB.prepare(
      "CREATE TABLE services (telemetry_pk INTEGER PRIMARY KEY, workspace_id TEXT NOT NULL)",
    ),
    env.CONTROL_DB.prepare("INSERT INTO workspaces (id, telemetry_pk) VALUES ('workspace-1', 1)"),
    env.CONTROL_DB.prepare(
      "INSERT INTO machines (telemetry_pk, workspace_id) VALUES (1, 'workspace-1')",
    ),
    env.CONTROL_DB.prepare(
      "INSERT INTO machines (telemetry_pk, workspace_id) VALUES (2, 'workspace-1')",
    ),
    env.CONTROL_DB.prepare(
      "INSERT INTO services (telemetry_pk, workspace_id) VALUES (10, 'workspace-1')",
    ),
  ]);
  await env.TELEMETRY_DB.batch([
    env.TELEMETRY_DB.prepare("DROP TABLE IF EXISTS telemetry_blocks_5m"),
    env.TELEMETRY_DB.prepare("DROP TABLE IF EXISTS state_events"),
    env.TELEMETRY_DB.prepare("DROP TABLE IF EXISTS retention_cursors"),
    env.TELEMETRY_DB.prepare(
      `CREATE TABLE telemetry_blocks_5m (
        machine_pk INTEGER NOT NULL,
        workspace_pk INTEGER NOT NULL,
        block_start INTEGER NOT NULL,
        PRIMARY KEY (machine_pk, block_start)
      ) WITHOUT ROWID`,
    ),
    env.TELEMETRY_DB.prepare(
      `CREATE TABLE state_events (
        workspace_pk INTEGER NOT NULL,
        resource_type INTEGER NOT NULL,
        resource_pk INTEGER NOT NULL,
        occurred_at INTEGER NOT NULL,
        event_id BLOB NOT NULL,
        PRIMARY KEY (resource_type, resource_pk, occurred_at, event_id)
      ) WITHOUT ROWID`,
    ),
    env.TELEMETRY_DB.prepare(
      `CREATE TABLE retention_cursors (
        workspace_pk INTEGER NOT NULL,
        table_kind TEXT NOT NULL,
        resource_pk INTEGER NOT NULL DEFAULT 0,
        time_cursor INTEGER NOT NULL DEFAULT 0,
        lease_until INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (workspace_pk, table_kind)
      ) WITHOUT ROWID`,
    ),
    env.TELEMETRY_DB.prepare(
      "INSERT INTO telemetry_blocks_5m (machine_pk, workspace_pk, block_start) VALUES (1, 1, 1)",
    ),
    env.TELEMETRY_DB.prepare(
      "INSERT INTO telemetry_blocks_5m (machine_pk, workspace_pk, block_start) VALUES (1, 1, 2)",
    ),
    env.TELEMETRY_DB.prepare(
      "INSERT INTO telemetry_blocks_5m (machine_pk, workspace_pk, block_start) VALUES (1, 1, 3)",
    ),
    env.TELEMETRY_DB.prepare(
      "INSERT INTO telemetry_blocks_5m (machine_pk, workspace_pk, block_start) VALUES (2, 1, 1)",
    ),
  ]);
});

describe("telemetry retention cursor", () => {
  it("does not advance past a resource while its delete batch is full", async () => {
    const now = 10 * DAY_MS;
    await expect(cleanTelemetryTarget(env, policy, MACHINE_RAW_TARGET, now, 40, 2)).resolves.toBe(
      2,
    );
    const firstCursor = await env.TELEMETRY_DB.prepare(
      "SELECT resource_pk FROM retention_cursors WHERE workspace_pk = 1 AND table_kind = 'machine_raw'",
    ).first<{ resource_pk: number }>();
    expect(firstCursor?.resource_pk).toBe(0);

    await expect(cleanTelemetryTarget(env, policy, MACHINE_RAW_TARGET, now, 40, 2)).resolves.toBe(
      2,
    );
    const remaining = await env.TELEMETRY_DB.prepare(
      "SELECT COUNT(*) AS count FROM telemetry_blocks_5m",
    ).first<{ count: number }>();
    expect(remaining?.count).toBe(0);
  });

  it("cleans state_events per machine and service PK with resumable resource cursors", async () => {
    const now = 50 * DAY_MS;
    const cutoff = now - policy.event_days * DAY_MS;
    const insertEvent = env.TELEMETRY_DB.prepare(
      `INSERT INTO state_events (workspace_pk, resource_type, resource_pk, occurred_at, event_id)
       VALUES (?, ?, ?, ?, ?)`,
    );
    await env.TELEMETRY_DB.batch([
      insertEvent.bind(1, 1, 1, 100, new Uint8Array([1]).buffer),
      insertEvent.bind(1, 1, 1, 200, new Uint8Array([2]).buffer),
      insertEvent.bind(1, 1, 1, 300, new Uint8Array([3]).buffer),
      insertEvent.bind(1, 1, 2, 100, new Uint8Array([4]).buffer),
      insertEvent.bind(1, 2, 10, 100, new Uint8Array([5]).buffer),
      insertEvent.bind(1, 2, 10, 200, new Uint8Array([6]).buffer),
      // Recent event and foreign-workspace event must remain untouched
      insertEvent.bind(1, 2, 10, cutoff + 1, new Uint8Array([7]).buffer),
      insertEvent.bind(2, 1, 1, 100, new Uint8Array([8]).buffer),
    ]);

    // First run with rowBatch = 2 fills on machine 1 (3 expired rows) and stays at cursor 0
    const first = await cleanStateEvents(env, policy, 0, 0, now, 40, 2);
    expect(first).toEqual({ deleted: 2, resourceCursor: 0, timeCursor: 0 });

    // Second run finishes machines 1 & 2, then fills rowBatch = 2 on service 10 -> stays in service phase (cursor = 1)
    const second = await cleanStateEvents(
      env,
      policy,
      first.resourceCursor,
      first.timeCursor,
      now,
      40,
      2,
    );
    expect(second).toEqual({ deleted: 4, resourceCursor: 1, timeCursor: 0 });

    // Third run finishes service 10 and resets resourceCursor to 0 with updated timeCursor
    const third = await cleanStateEvents(
      env,
      policy,
      second.resourceCursor,
      second.timeCursor,
      now,
      40,
      2,
    );
    expect(third).toEqual({ deleted: 0, resourceCursor: 0, timeCursor: cutoff });

    const remaining = await env.TELEMETRY_DB.prepare(
      `SELECT workspace_pk, resource_type, resource_pk, occurred_at
       FROM state_events ORDER BY workspace_pk, resource_type, resource_pk, occurred_at`,
    ).all<{
      workspace_pk: number;
      resource_type: number;
      resource_pk: number;
      occurred_at: number;
    }>();
    expect(remaining.results).toEqual([
      { workspace_pk: 1, resource_type: 2, resource_pk: 10, occurred_at: cutoff + 1 },
      { workspace_pk: 2, resource_type: 1, resource_pk: 1, occurred_at: 100 },
    ]);
  });
});
