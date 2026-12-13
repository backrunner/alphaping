import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import {
  cleanRetentionRunHistory,
  loadRetentionPolicyBatch,
  processRetentionPolicies,
  resolveRetentionWorkspaceCursor,
} from "./index";

beforeEach(async () => {
  await env.CONTROL_DB.batch([
    env.CONTROL_DB.prepare("DROP TABLE IF EXISTS retention_policies"),
    env.CONTROL_DB.prepare("DROP TABLE IF EXISTS workspaces"),
    env.CONTROL_DB.prepare(
      `CREATE TABLE workspaces (
        id TEXT PRIMARY KEY NOT NULL,
        telemetry_pk INTEGER NOT NULL,
        deleted_at INTEGER,
        purge_started_at INTEGER
      )`,
    ),
    env.CONTROL_DB.prepare(
      `CREATE TABLE retention_policies (
        workspace_id TEXT PRIMARY KEY NOT NULL,
        raw_days INTEGER NOT NULL,
        rollup_5m_days INTEGER NOT NULL,
        rollup_1h_days INTEGER NOT NULL,
        event_days INTEGER NOT NULL,
        audit_log_days INTEGER NOT NULL,
        expired_announcement_grace_days INTEGER NOT NULL,
        soft_delete_grace_days INTEGER NOT NULL
      )`,
    ),
  ]);
  await env.TELEMETRY_DB.batch([
    env.TELEMETRY_DB.prepare("DROP TABLE IF EXISTS retention_runs"),
    env.TELEMETRY_DB.prepare(
      `CREATE TABLE retention_runs (
        run_id TEXT PRIMARY KEY NOT NULL,
        started_at INTEGER NOT NULL DEFAULT 0,
        completed_at INTEGER,
        error_code TEXT,
        workspace_cursor INTEGER NOT NULL DEFAULT 0
      )`,
    ),
  ]);
  for (let workspacePk = 1; workspacePk <= 3; workspacePk += 1) {
    const workspaceId = `workspace-${workspacePk}`;
    await env.CONTROL_DB.batch([
      env.CONTROL_DB.prepare("INSERT INTO workspaces (id, telemetry_pk) VALUES (?, ?)").bind(
        workspaceId,
        workspacePk,
      ),
      env.CONTROL_DB.prepare(
        `INSERT INTO retention_policies
          (workspace_id, raw_days, rollup_5m_days, rollup_1h_days, event_days,
           audit_log_days, expired_announcement_grace_days, soft_delete_grace_days)
         VALUES (?, 7, 30, 365, 365, 365, 7, 7)`,
      ).bind(workspaceId),
    ]);
  }
});

describe("retention policy scheduler", () => {
  it("rotates bounded workspace batches and restarts after the final page", async () => {
    await env.TELEMETRY_DB.prepare(
      `INSERT INTO retention_runs (run_id, completed_at, error_code, workspace_cursor)
       VALUES ('retention:1752580800000', 1, NULL, 0)`,
    ).run();

    const first = await loadRetentionPolicyBatch(
      env.CONTROL_DB,
      env.TELEMETRY_DB,
      "retention:1752584400000",
      2,
    );
    expect(first.policies.map(({ workspace_pk }) => workspace_pk)).toEqual([1, 2]);
    expect(first.workspaceCursor).toBe(0);
    expect(first.nextWorkspaceCursor).toBe(2);
    await env.TELEMETRY_DB.prepare(
      `INSERT INTO retention_runs (run_id, completed_at, error_code, workspace_cursor)
       VALUES ('retention:1752584400000', 2, NULL, ?)`,
    )
      .bind(first.nextWorkspaceCursor)
      .run();

    const second = await loadRetentionPolicyBatch(
      env.CONTROL_DB,
      env.TELEMETRY_DB,
      "retention:1752588000000",
      2,
    );
    expect(second.policies.map(({ workspace_pk }) => workspace_pk)).toEqual([3]);
    expect(second.workspaceCursor).toBe(2);
    expect(second.nextWorkspaceCursor).toBe(0);
    await env.TELEMETRY_DB.prepare(
      `INSERT INTO retention_runs (run_id, completed_at, error_code, workspace_cursor)
       VALUES ('retention:1752588000000', 3, NULL, ?)`,
    )
      .bind(second.nextWorkspaceCursor)
      .run();

    const restarted = await loadRetentionPolicyBatch(
      env.CONTROL_DB,
      env.TELEMETRY_DB,
      "retention:1752591600000",
      2,
    );
    expect(restarted.policies.map(({ workspace_pk }) => workspace_pk)).toEqual([1, 2]);
  });

  it("ignores the cursor from a failed run", async () => {
    await env.TELEMETRY_DB.batch([
      env.TELEMETRY_DB.prepare(
        `INSERT INTO retention_runs (run_id, completed_at, error_code, workspace_cursor)
         VALUES ('retention:1752580800000', 1, NULL, 1)`,
      ),
      env.TELEMETRY_DB.prepare(
        `INSERT INTO retention_runs (run_id, completed_at, error_code, workspace_cursor)
         VALUES ('retention:1752584400000', 2, 'retention_failed', 3)`,
      ),
    ]);

    const batch = await loadRetentionPolicyBatch(
      env.CONTROL_DB,
      env.TELEMETRY_DB,
      "retention:1752588000000",
      2,
    );
    expect(batch.policies.map(({ workspace_pk }) => workspace_pk)).toEqual([2, 3]);
  });

  it("continues past a failed workspace or an overlapping lease", async () => {
    await env.TELEMETRY_DB.prepare(
      `INSERT INTO retention_runs (run_id, completed_at, error_code, workspace_cursor)
       VALUES ('retention:1752580800000', 1, NULL, 1)`,
    ).run();

    const batch = await loadRetentionPolicyBatch(
      env.CONTROL_DB,
      env.TELEMETRY_DB,
      "retention:1752584400000",
      2,
    );
    expect(batch.workspaceCursor).toBe(1);
    expect(batch.nextWorkspaceCursor).toBe(0);
    const progress = await processRetentionPolicies(
      batch.policies,
      () => true,
      async (policy) => {
        if (policy.workspace_pk === 2) throw new Error("transient D1 error");
        return { deletedRows: 0, processed: false };
      },
    );
    expect(progress.failedWorkspaces).toBe(1);
    expect(progress.skippedWorkspaces).toBe(1);
    expect(progress.lastAttemptedWorkspace).toBe(3);
    expect(resolveRetentionWorkspaceCursor(batch, progress)).toBe(0);
  });

  it("stops before the wall-time reserve and retains every unprocessed workspace", async () => {
    let processed = 0;
    const batch = await loadRetentionPolicyBatch(
      env.CONTROL_DB,
      env.TELEMETRY_DB,
      "retention:1752584400000",
      3,
    );
    const progress = await processRetentionPolicies(
      batch.policies,
      () => processed < 1,
      async () => {
        processed += 1;
        return { deletedRows: 2, processed: true };
      },
    );

    expect(progress).toEqual({
      deletedRows: 2,
      skippedWorkspaces: 2,
      failedWorkspaces: 0,
      lastAttemptedWorkspace: 1,
      lastContiguousCompletedWorkspace: 1,
      deadlineReached: true,
    });
    expect(resolveRetentionWorkspaceCursor(batch, progress)).toBe(1);
  });

  it("does not advance cursor past a skipped or failed workspace when interrupted by the deadline", async () => {
    const batch = await loadRetentionPolicyBatch(
      env.CONTROL_DB,
      env.TELEMETRY_DB,
      "retention:1752584400000",
      3,
    );

    let attempts = 0;
    const leaseContended = await processRetentionPolicies(
      batch.policies,
      () => attempts < 2,
      async (policy) => {
        attempts += 1;
        if (policy.workspace_pk === 1) return { deletedRows: 0, processed: false };
        return { deletedRows: 4, processed: true };
      },
    );
    expect(leaseContended).toEqual({
      deletedRows: 4,
      skippedWorkspaces: 2,
      failedWorkspaces: 0,
      lastAttemptedWorkspace: 2,
      lastContiguousCompletedWorkspace: null,
      deadlineReached: true,
    });
    expect(resolveRetentionWorkspaceCursor(batch, leaseContended)).toBe(0);

    await env.CONTROL_DB.batch([
      env.CONTROL_DB.prepare("INSERT INTO workspaces (id, telemetry_pk) VALUES ('workspace-4', 4)"),
      env.CONTROL_DB.prepare(
        `INSERT INTO retention_policies
          (workspace_id, raw_days, rollup_5m_days, rollup_1h_days, event_days,
           audit_log_days, expired_announcement_grace_days, soft_delete_grace_days)
         VALUES ('workspace-4', 7, 30, 365, 365, 365, 7, 7)`,
      ),
    ]);
    const fourBatch = await loadRetentionPolicyBatch(
      env.CONTROL_DB,
      env.TELEMETRY_DB,
      "retention:1752584400000",
      4,
    );
    attempts = 0;
    const failedMidBatch = await processRetentionPolicies(
      fourBatch.policies,
      () => attempts < 3,
      async (policy) => {
        attempts += 1;
        if (policy.workspace_pk === 2) throw new Error("transient D1 error");
        return { deletedRows: 1, processed: true };
      },
    );
    expect(failedMidBatch).toEqual({
      deletedRows: 2,
      skippedWorkspaces: 1,
      failedWorkspaces: 1,
      lastAttemptedWorkspace: 3,
      lastContiguousCompletedWorkspace: 1,
      deadlineReached: true,
    });
    expect(resolveRetentionWorkspaceCursor(fourBatch, failedMidBatch)).toBe(1);
  });

  it("deletes old run history in bounded batches after preserving the current run", async () => {
    const now = 100 * 86_400_000;
    const cutoff = now - 30 * 86_400_000;
    await env.TELEMETRY_DB.batch([
      env.TELEMETRY_DB.prepare(
        `INSERT INTO retention_runs (run_id, started_at, completed_at, error_code)
         VALUES ('retention:old-1', 1, 1, NULL)`,
      ),
      env.TELEMETRY_DB.prepare(
        `INSERT INTO retention_runs (run_id, started_at, completed_at, error_code)
         VALUES ('retention:old-2', 2, 2, 'retention_failed')`,
      ),
      env.TELEMETRY_DB.prepare(
        `INSERT INTO retention_runs (run_id, started_at, completed_at, error_code)
         VALUES ('retention:old-3', 3, NULL, NULL)`,
      ),
      env.TELEMETRY_DB.prepare(
        `INSERT INTO retention_runs (run_id, started_at, completed_at, error_code)
         VALUES ('retention:recent', ?, ?, NULL)`,
      ).bind(cutoff + 1, cutoff + 2),
      env.TELEMETRY_DB.prepare(
        `INSERT INTO retention_runs (run_id, started_at, completed_at, error_code)
         VALUES ('retention:current', ?, ?, NULL)`,
      ).bind(now, now),
    ]);

    await expect(
      cleanRetentionRunHistory(env.TELEMETRY_DB, "retention:current", now, 2),
    ).resolves.toBe(2);
    await expect(
      env.TELEMETRY_DB.prepare("SELECT run_id FROM retention_runs ORDER BY run_id")
        .all<{ run_id: string }>()
        .then((rows) => rows.results.map((row) => row.run_id)),
    ).resolves.toEqual(["retention:current", "retention:old-3", "retention:recent"]);

    await expect(
      cleanRetentionRunHistory(env.TELEMETRY_DB, "retention:current", now, 2),
    ).resolves.toBe(1);
    await expect(
      env.TELEMETRY_DB.prepare("SELECT run_id FROM retention_runs ORDER BY run_id")
        .all<{ run_id: string }>()
        .then((rows) => rows.results.map((row) => row.run_id)),
    ).resolves.toEqual(["retention:current", "retention:recent"]);
  });
});
