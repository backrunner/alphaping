import { cleanArtifactBucket } from "./artifact-retention";
import {
  cleanAgentCommands,
  cleanAuditLogs,
  cleanExpiredAnnouncements,
  cleanNotificationDeliveries,
  cleanOrphanCheckSecrets,
} from "./control-retention";
import { acquireWorkspaceRetentionLease, releaseWorkspaceRetentionLease } from "./cursor";
import { finalizeDeletedWorkspace, finalizeSoftDeletedResources } from "./soft-delete";
import {
  cleanStateEvents,
  cleanTelemetryHistory,
  type RetentionPolicyRow,
} from "./telemetry-retention";

const POLICY_BATCH = 100;
const RUN_WORK_BUDGET_MS = 12 * 60_000;
const RUN_HISTORY_RETENTION_MS = 30 * 86_400_000;
const RUN_HISTORY_BATCH = 100;

export interface RetentionPolicyBatch {
  policies: readonly RetentionPolicyRow[];
  workspaceCursor: number;
  nextWorkspaceCursor: number;
}

export interface WorkspaceCleanupResult {
  deletedRows: number;
  processed: boolean;
}

export interface RetentionPolicyProgress {
  deletedRows: number;
  skippedWorkspaces: number;
  failedWorkspaces: number;
  lastAttemptedWorkspace: number | null;
  lastContiguousCompletedWorkspace: number | null;
  deadlineReached: boolean;
}

export async function processRetentionPolicies(
  policies: readonly RetentionPolicyRow[],
  shouldContinue: () => boolean,
  clean: (policy: RetentionPolicyRow) => Promise<WorkspaceCleanupResult>,
): Promise<RetentionPolicyProgress> {
  let deletedRows = 0;
  let skippedWorkspaces = 0;
  let failedWorkspaces = 0;
  let lastAttemptedWorkspace: number | null = null;
  let lastContiguousCompletedWorkspace: number | null = null;
  let contiguous = true;
  for (let index = 0; index < policies.length; index += 1) {
    if (!shouldContinue()) {
      return {
        deletedRows,
        skippedWorkspaces: skippedWorkspaces + policies.length - index,
        failedWorkspaces,
        lastAttemptedWorkspace,
        lastContiguousCompletedWorkspace,
        deadlineReached: true,
      };
    }
    const policy = policies[index];
    if (!policy) throw new Error("retention policy batch changed during iteration");
    try {
      const result = await clean(policy);
      deletedRows += result.deletedRows;
      if (result.processed) {
        if (contiguous) {
          lastContiguousCompletedWorkspace = policy.workspace_pk;
        }
      } else {
        skippedWorkspaces += 1;
        contiguous = false;
      }
    } catch {
      failedWorkspaces += 1;
      contiguous = false;
      console.warn(
        JSON.stringify({ event: "workspace_retention_failed", workspacePk: policy.workspace_pk }),
      );
    }
    lastAttemptedWorkspace = policy.workspace_pk;
  }
  return {
    deletedRows,
    skippedWorkspaces,
    failedWorkspaces,
    lastAttemptedWorkspace,
    lastContiguousCompletedWorkspace,
    deadlineReached: false,
  };
}

export function resolveRetentionWorkspaceCursor(
  policyBatch: RetentionPolicyBatch,
  progress: RetentionPolicyProgress,
): number {
  return progress.deadlineReached
    ? (progress.lastContiguousCompletedWorkspace ?? policyBatch.workspaceCursor)
    : policyBatch.nextWorkspaceCursor;
}

export async function cleanRetentionRunHistory(
  telemetryDb: D1Database,
  currentRunId: string,
  now: number,
  batch = RUN_HISTORY_BATCH,
): Promise<number> {
  if (!Number.isInteger(batch) || batch < 1 || batch > RUN_HISTORY_BATCH) {
    throw new Error("retention run history batch must be between 1 and 100");
  }
  const result = await telemetryDb
    .prepare(
      `DELETE FROM retention_runs WHERE run_id IN (
         SELECT run_id FROM retention_runs
         WHERE started_at < ? AND run_id != ?
         ORDER BY started_at, run_id LIMIT ?
       )`,
    )
    .bind(now - RUN_HISTORY_RETENTION_MS, currentRunId, batch)
    .run();
  return result.meta.changes ?? 0;
}

export async function loadRetentionPolicyBatch(
  controlDb: D1Database,
  telemetryDb: D1Database,
  runId: string,
  policyBatch = POLICY_BATCH,
): Promise<RetentionPolicyBatch> {
  if (!Number.isInteger(policyBatch) || policyBatch < 1 || policyBatch > POLICY_BATCH) {
    throw new Error("retention policy batch must be between 1 and 100");
  }
  const previous = await telemetryDb
    .prepare(
      `SELECT workspace_cursor FROM retention_runs
       WHERE run_id < ? AND completed_at IS NOT NULL
         AND (error_code IS NULL OR error_code = 'retention_partial')
       ORDER BY run_id DESC LIMIT 1`,
    )
    .bind(runId)
    .first<{ workspace_cursor: number }>();
  const workspaceCursor = previous?.workspace_cursor ?? 0;
  const rows = await controlDb
    .prepare(
      `SELECT w.id AS workspace_id, w.telemetry_pk AS workspace_pk,
              w.deleted_at AS workspace_deleted_at,
              w.purge_started_at AS workspace_purge_started_at,
              p.raw_days, p.rollup_5m_days, p.rollup_1h_days, p.event_days,
              p.audit_log_days, p.expired_announcement_grace_days,
              p.soft_delete_grace_days
       FROM retention_policies p JOIN workspaces w ON w.id = p.workspace_id
       WHERE w.telemetry_pk > ?
       ORDER BY w.telemetry_pk LIMIT ?`,
    )
    .bind(workspaceCursor, policyBatch + 1)
    .all<RetentionPolicyRow>();
  const policies = rows.results.slice(0, policyBatch);
  return {
    policies,
    workspaceCursor,
    nextWorkspaceCursor:
      rows.results.length > policyBatch ? (policies.at(-1)?.workspace_pk ?? 0) : 0,
  };
}

async function cleanWorkspace(
  env: Env,
  policy: RetentionPolicyRow,
  now: number,
): Promise<WorkspaceCleanupResult> {
  const lease = await acquireWorkspaceRetentionLease(
    env.TELEMETRY_DB,
    policy.workspace_pk,
    Date.now(),
  );
  if (!lease) return { deletedRows: 0, processed: false };

  const telemetry = await cleanTelemetryHistory(env, policy, now);
  const events = await cleanStateEvents(
    env,
    policy,
    lease.eventResourceCursor,
    lease.eventTimeCursor,
    now,
  );
  const announcements = await cleanExpiredAnnouncements(
    env.CONTROL_DB,
    policy.workspace_id,
    now,
    policy.expired_announcement_grace_days,
  );
  const auditLogs = await cleanAuditLogs(
    env.CONTROL_DB,
    policy.workspace_id,
    now,
    policy.audit_log_days,
  );
  const softDeletes = await finalizeSoftDeletedResources(env, policy, now);
  const notifications = await cleanNotificationDeliveries(
    env.CONTROL_DB,
    policy.workspace_id,
    now,
    policy.audit_log_days,
  );
  const orphanSecrets = await cleanOrphanCheckSecrets(env.CONTROL_DB, policy.workspace_id, now);
  await releaseWorkspaceRetentionLease(
    env.TELEMETRY_DB,
    lease,
    events.timeCursor,
    Date.now(),
    events.resourceCursor,
  );
  const workspace = await finalizeDeletedWorkspace(env, policy, now);
  return {
    deletedRows:
      telemetry +
      events.deleted +
      announcements +
      auditLogs +
      notifications +
      softDeletes +
      orphanSecrets +
      workspace,
    processed: true,
  };
}

export async function runRetention(env: Env, scheduledTime: number): Promise<void> {
  const runId = `retention:${scheduledTime}`;
  const deadline = Date.now() + RUN_WORK_BUDGET_MS;
  const claimed = await env.TELEMETRY_DB.prepare(
    "INSERT OR IGNORE INTO retention_runs (run_id, started_at, deleted_rows) VALUES (?, ?, 0)",
  )
    .bind(runId, Date.now())
    .run();
  if ((claimed.meta.changes ?? 0) !== 1) return;

  let failedTasks: number;
  try {
    const policyBatch = await loadRetentionPolicyBatch(env.CONTROL_DB, env.TELEMETRY_DB, runId);
    const progress = await processRetentionPolicies(
      policyBatch.policies,
      () => Date.now() < deadline,
      (policy) => cleanWorkspace(env, policy, scheduledTime),
    );
    const [commands, artifacts] = await Promise.allSettled([
      cleanAgentCommands(env.CONTROL_DB, scheduledTime),
      cleanArtifactBucket(env, scheduledTime),
    ]);
    failedTasks =
      progress.failedWorkspaces +
      Number(commands.status === "rejected") +
      Number(artifacts.status === "rejected");
    const deleted =
      progress.deletedRows + (commands.status === "fulfilled" ? commands.value.deleted : 0);
    const workspaceCursor = resolveRetentionWorkspaceCursor(policyBatch, progress);
    const completed = await env.TELEMETRY_DB.prepare(
      `UPDATE retention_runs
       SET completed_at = ?, deleted_rows = ?, workspace_cursor = ?, error_code = ?
       WHERE run_id = ?`,
    )
      .bind(
        Date.now(),
        deleted,
        workspaceCursor,
        failedTasks > 0 ? "retention_partial" : null,
        runId,
      )
      .run();
    if ((completed.meta.changes ?? 0) !== 1) {
      throw new Error("retention_run_completion_conflict");
    }
    let deletedRunHistory = 0;
    try {
      deletedRunHistory = await cleanRetentionRunHistory(env.TELEMETRY_DB, runId, Date.now());
    } catch {
      console.warn(JSON.stringify({ event: "retention_run_history_cleanup_failed" }));
    }
    console.log(
      JSON.stringify({
        event: "retention_completed",
        deletedRows: deleted,
        expiredCommands: commands.status === "fulfilled" ? commands.value.expired : null,
        scannedArtifacts: artifacts.status === "fulfilled" ? artifacts.value.scanned : null,
        deletedArtifacts: artifacts.status === "fulfilled" ? artifacts.value.deleted : null,
        skippedArtifactPrefixes:
          artifacts.status === "fulfilled" ? artifacts.value.skippedPrefixes : null,
        failedTasks,
        skippedWorkspaces: progress.skippedWorkspaces,
        deadlineReached: progress.deadlineReached,
        deletedRunHistory,
      }),
    );
  } catch (error) {
    await env.TELEMETRY_DB.prepare(
      "UPDATE retention_runs SET completed_at = ?, error_code = ? WHERE run_id = ?",
    )
      .bind(Date.now(), "retention_failed", runId)
      .run();
    throw error;
  }
  if (failedTasks > 0) throw new Error(`retention_tasks_failed:${failedTasks}`);
}

export default {
  async scheduled(event, env, ctx): Promise<void> {
    ctx.waitUntil(runRetention(env, event.scheduledTime));
  },
} satisfies ExportedHandler<Env>;
