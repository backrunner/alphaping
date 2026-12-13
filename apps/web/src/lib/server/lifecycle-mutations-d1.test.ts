import { Miniflare } from "miniflare";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./monitoring-access.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./monitoring-access.js")>();
  return {
    ...actual,
    loadMonitoringAccess: vi.fn(async () => ({
      workspaceId: "workspace-1",
      role: "admin",
      grants: [],
    })),
  };
});

import {
  regenerateMachineEnrollmentToken,
  restoreResource,
  revokeMachineEnrollmentToken,
  softDeleteResource,
} from "./resources.js";
import { createWorkspaceInvitation, revokeWorkspaceInvitation } from "./workspace-invitations.js";
import {
  canUserCreateWorkspace,
  createWorkspace,
  listUserWorkspacePage,
  restoreWorkspace,
  softDeleteWorkspace,
} from "./workspace-lifecycle.js";

let miniflare: Miniflare;
let database: D1Database;

beforeEach(async () => {
  miniflare = new Miniflare({
    compatibilityDate: "2026-07-17",
    d1Databases: { CONTROL_DB: "control-test" },
    modules: true,
    script: "export default { fetch() { return new Response('ok'); } }",
  });
  database = await miniflare.getD1Database("CONTROL_DB");
  await database.batch([
    database.prepare(
      `CREATE TABLE user (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL
      )`,
    ),
    database.prepare(
      `CREATE TABLE resource_grants (
        workspace_id TEXT NOT NULL,
        subject_user_id TEXT NOT NULL,
        resource_type TEXT NOT NULL,
        resource_id TEXT NOT NULL,
        capability TEXT NOT NULL,
        effect TEXT NOT NULL
      )`,
    ),
    database.prepare(
      `CREATE TABLE workspaces (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER,
        purge_started_at INTEGER
      )`,
    ),
    database.prepare(
      `CREATE TABLE memberships (
        workspace_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        role TEXT NOT NULL,
        status TEXT NOT NULL,
        updated_at INTEGER NOT NULL DEFAULT 1
      )`,
    ),
    database.prepare(
      `CREATE TABLE retention_policies (
        workspace_id TEXT PRIMARY KEY,
        soft_delete_grace_days INTEGER NOT NULL
      )`,
    ),
    database.prepare(
      `CREATE TABLE machines (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        name TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER,
        purge_started_at INTEGER
      )`,
    ),
    database.prepare(
      `CREATE TABLE workspace_invitations (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        email TEXT NOT NULL,
        role TEXT NOT NULL,
        token_digest BLOB,
        expires_at INTEGER NOT NULL,
        accepted_at INTEGER,
        revoked_at INTEGER,
        created_by TEXT,
        created_at INTEGER NOT NULL
      )`,
    ),
    database.prepare(
      `CREATE TABLE agent_enrollment_tokens (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        machine_id TEXT NOT NULL,
        token_digest BLOB,
        expires_at INTEGER NOT NULL,
        used_at INTEGER,
        revoked_at INTEGER,
        created_by TEXT,
        created_at INTEGER NOT NULL
      )`,
    ),
    database.prepare(
      `CREATE TABLE audit_logs (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        actor_user_id TEXT NOT NULL,
        action TEXT NOT NULL,
        resource_type TEXT NOT NULL,
        resource_id TEXT NOT NULL,
        before_digest TEXT,
        after_digest TEXT,
        metadata_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      )`,
    ),
    database.prepare(
      `INSERT INTO workspaces VALUES
        ('workspace-1', 'Operations', 'operations', 1, NULL, NULL)`,
    ),
    database.prepare(
      `INSERT INTO memberships VALUES
        ('workspace-1', 'user-1', 'admin', 'active', 1)`,
    ),
    database.prepare(`INSERT INTO retention_policies VALUES ('workspace-1', 7)`),
    database.prepare(
      `INSERT INTO machines VALUES ('machine-1', 'workspace-1', 'Edge', 1, NULL, NULL)`,
    ),
    database.prepare(
      `INSERT INTO workspace_invitations VALUES
        ('invitation-1', 'workspace-1', 'member@example.com', 'member', NULL,
         4102444800000, NULL, NULL, 'user-1', 1)`,
    ),
    database.prepare(
      `INSERT INTO agent_enrollment_tokens VALUES
        ('token-1', 'workspace-1', 'machine-1', NULL, 4102444800000, NULL, NULL, 'user-1', 1)`,
    ),
  ]);
});

afterEach(async () => {
  await miniflare.dispose();
});

function mutateBeforeBatch(db: D1Database, mutation: string): D1Database {
  return new Proxy(db, {
    get(target, property) {
      if (property !== "batch") {
        const value = Reflect.get(target, property);
        return typeof value === "function" ? value.bind(target) : value;
      }
      return async <T>(statements: D1PreparedStatement[]) => {
        await target.prepare(mutation).run();
        return target.batch<T>(statements);
      };
    },
  });
}

async function expectNoAuditRows(): Promise<void> {
  await expect(
    database.prepare("SELECT COUNT(*) AS count FROM audit_logs").first<{ count: number }>(),
  ).resolves.toEqual({ count: 0 });
}

describe("stale lifecycle mutations", () => {
  it("rejects resource deletion after another request deletes it", async () => {
    const stale = mutateBeforeBatch(
      database,
      "UPDATE machines SET deleted_at = 10 WHERE id = 'machine-1'",
    );

    await expect(
      softDeleteResource(stale, "operations", "user-1", "machine", "machine-1"),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      database
        .prepare("SELECT deleted_at FROM machines WHERE id = 'machine-1'")
        .first<{ deleted_at: number }>(),
    ).resolves.toEqual({ deleted_at: 10 });
    await expectNoAuditRows();
  });

  it("rejects resource restoration after another request restores it", async () => {
    const deletedAt = Date.now() - 1_000;
    await database
      .prepare("UPDATE machines SET deleted_at = ? WHERE id = 'machine-1'")
      .bind(deletedAt)
      .run();
    const stale = mutateBeforeBatch(
      database,
      "UPDATE machines SET deleted_at = NULL WHERE id = 'machine-1'",
    );

    await expect(
      restoreResource(stale, "operations", "user-1", "machine", "machine-1"),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      database
        .prepare("SELECT deleted_at FROM machines WHERE id = 'machine-1'")
        .first<{ deleted_at: number | null }>(),
    ).resolves.toEqual({ deleted_at: null });
    await expectNoAuditRows();
  });

  it("rejects resource deletion after the actor loses administrator access", async () => {
    const stale = mutateBeforeBatch(
      database,
      "UPDATE memberships SET role = 'member' WHERE workspace_id = 'workspace-1' AND user_id = 'user-1'",
    );

    await expect(
      softDeleteResource(stale, "operations", "user-1", "machine", "machine-1"),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      database
        .prepare("SELECT deleted_at FROM machines WHERE id = 'machine-1'")
        .first<{ deleted_at: number | null }>(),
    ).resolves.toEqual({ deleted_at: null });
    await expectNoAuditRows();
  });

  it("rejects resource restoration after the actor loses administrator access", async () => {
    const deletedAt = Date.now() - 1_000;
    await database
      .prepare("UPDATE machines SET deleted_at = ? WHERE id = 'machine-1'")
      .bind(deletedAt)
      .run();
    const stale = mutateBeforeBatch(
      database,
      "UPDATE memberships SET role = 'member' WHERE workspace_id = 'workspace-1' AND user_id = 'user-1'",
    );

    await expect(
      restoreResource(stale, "operations", "user-1", "machine", "machine-1"),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      database
        .prepare("SELECT deleted_at FROM machines WHERE id = 'machine-1'")
        .first<{ deleted_at: number | null }>(),
    ).resolves.toEqual({ deleted_at: deletedAt });
    await expectNoAuditRows();
  });

  it("rejects resource restoration after retention claims finalization", async () => {
    const deletedAt = Date.now() - 1_000;
    await database
      .prepare("UPDATE machines SET deleted_at = ? WHERE id = 'machine-1'")
      .bind(deletedAt)
      .run();
    const stale = mutateBeforeBatch(
      database,
      "UPDATE machines SET purge_started_at = 1 WHERE id = 'machine-1'",
    );

    await expect(
      restoreResource(stale, "operations", "user-1", "machine", "machine-1"),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      database
        .prepare("SELECT deleted_at, purge_started_at FROM machines WHERE id = 'machine-1'")
        .first<{ deleted_at: number; purge_started_at: number }>(),
    ).resolves.toEqual({ deleted_at: deletedAt, purge_started_at: 1 });
    await expectNoAuditRows();
  });

  it("rejects workspace deletion after another request deletes it", async () => {
    const stale = mutateBeforeBatch(
      database,
      "UPDATE workspaces SET deleted_at = 10 WHERE id = 'workspace-1'",
    );

    await expect(
      softDeleteWorkspace(stale, "operations", "user-1", "operations"),
    ).rejects.toMatchObject({ status: 409 });
    await expectNoAuditRows();
  });

  it("rejects workspace deletion after the actor loses administrator access", async () => {
    const stale = mutateBeforeBatch(
      database,
      "UPDATE memberships SET role = 'member' WHERE workspace_id = 'workspace-1' AND user_id = 'user-1'",
    );

    await expect(
      softDeleteWorkspace(stale, "operations", "user-1", "operations"),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      database
        .prepare("SELECT deleted_at FROM workspaces WHERE id = 'workspace-1'")
        .first<{ deleted_at: number | null }>(),
    ).resolves.toEqual({ deleted_at: null });
    await expectNoAuditRows();
  });

  it("rejects workspace restoration after another request restores it", async () => {
    const deletedAt = Date.now() - 1_000;
    await database
      .prepare("UPDATE workspaces SET deleted_at = ? WHERE id = 'workspace-1'")
      .bind(deletedAt)
      .run();
    const stale = mutateBeforeBatch(
      database,
      "UPDATE workspaces SET deleted_at = NULL WHERE id = 'workspace-1'",
    );

    await expect(restoreWorkspace(stale, "workspace-1", "user-1")).rejects.toMatchObject({
      status: 409,
    });
    await expectNoAuditRows();
  });

  it("rejects workspace restoration after the actor loses administrator access", async () => {
    const deletedAt = Date.now() - 1_000;
    await database
      .prepare("UPDATE workspaces SET deleted_at = ? WHERE id = 'workspace-1'")
      .bind(deletedAt)
      .run();
    const stale = mutateBeforeBatch(
      database,
      "UPDATE memberships SET role = 'member' WHERE workspace_id = 'workspace-1' AND user_id = 'user-1'",
    );

    await expect(restoreWorkspace(stale, "workspace-1", "user-1")).rejects.toMatchObject({
      status: 409,
    });
    await expect(
      database
        .prepare("SELECT deleted_at FROM workspaces WHERE id = 'workspace-1'")
        .first<{ deleted_at: number | null }>(),
    ).resolves.toEqual({ deleted_at: deletedAt });
    await expectNoAuditRows();
  });

  it("rejects workspace restoration after retention claims finalization", async () => {
    const deletedAt = Date.now() - 1_000;
    await database
      .prepare("UPDATE workspaces SET deleted_at = ? WHERE id = 'workspace-1'")
      .bind(deletedAt)
      .run();
    const stale = mutateBeforeBatch(
      database,
      "UPDATE workspaces SET purge_started_at = 1 WHERE id = 'workspace-1'",
    );

    await expect(restoreWorkspace(stale, "workspace-1", "user-1")).rejects.toMatchObject({
      status: 409,
    });
    await expect(
      database
        .prepare("SELECT deleted_at, purge_started_at FROM workspaces WHERE id = 'workspace-1'")
        .first<{ deleted_at: number; purge_started_at: number }>(),
    ).resolves.toEqual({ deleted_at: deletedAt, purge_started_at: 1 });
    await expectNoAuditRows();
  });

  it("rejects invitation revocation after another request revokes it", async () => {
    const stale = mutateBeforeBatch(
      database,
      "UPDATE workspace_invitations SET revoked_at = 10 WHERE id = 'invitation-1'",
    );

    await expect(
      revokeWorkspaceInvitation(stale, "operations", "user-1", "invitation-1"),
    ).rejects.toMatchObject({ status: 409 });
    await expectNoAuditRows();
  });

  it("rejects invitation creation after the actor loses administrator access", async () => {
    const stale = mutateBeforeBatch(
      database,
      "UPDATE memberships SET role = 'member' WHERE workspace_id = 'workspace-1' AND user_id = 'user-1'",
    );

    await expect(
      createWorkspaceInvitation(stale, "operations", "user-1", "0".repeat(64), {
        email: "new@example.com",
        role: "member",
      }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      database
        .prepare("SELECT COUNT(*) AS count FROM workspace_invitations")
        .first<{ count: number }>(),
    ).resolves.toEqual({ count: 1 });
    await expectNoAuditRows();
  });

  it("rejects enrollment revocation after another request revokes it", async () => {
    const stale = mutateBeforeBatch(
      database,
      "UPDATE agent_enrollment_tokens SET revoked_at = 10 WHERE id = 'token-1'",
    );

    await expect(
      revokeMachineEnrollmentToken(stale, "operations", "user-1", "machine-1", "token-1"),
    ).rejects.toMatchObject({ status: 409 });
    await expectNoAuditRows();
  });

  it("rejects enrollment regeneration after the actor loses administrator access", async () => {
    const stale = mutateBeforeBatch(
      database,
      "UPDATE memberships SET role = 'member' WHERE workspace_id = 'workspace-1' AND user_id = 'user-1'",
    );

    await expect(
      regenerateMachineEnrollmentToken(stale, "operations", "user-1", "0".repeat(64), "machine-1"),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      database.prepare("SELECT id, revoked_at FROM agent_enrollment_tokens ORDER BY id").all(),
    ).resolves.toMatchObject({ results: [{ id: "token-1", revoked_at: null }] });
    await expectNoAuditRows();
  });
});

describe("workspace membership pagination", () => {
  it("keeps memberships beyond the former collection limit addressable", async () => {
    await database.batch([
      database.prepare(
        `WITH RECURSIVE sequence(value) AS (
           VALUES (1) UNION ALL SELECT value + 1 FROM sequence WHERE value < 120
         )
         INSERT INTO workspaces
           SELECT printf('workspace-%03d', value), printf('Workspace %03d', value),
                  printf('workspace-%03d', value), 1,
                  CASE WHEN value = 120 THEN 100 ELSE NULL END, NULL
           FROM sequence`,
      ),
      database.prepare(
        `WITH RECURSIVE sequence(value) AS (
           VALUES (1) UNION ALL SELECT value + 1 FROM sequence WHERE value < 120
         )
         INSERT INTO memberships
           SELECT printf('workspace-%03d', value), 'user-1',
                  CASE WHEN value % 2 = 0 THEN 'admin' ELSE 'member' END, 'active', 1
           FROM sequence`,
      ),
    ]);

    const match = await listUserWorkspacePage(database, "user-1", {
      query: " /WORKSPACE-100 ",
      page: 3,
    });
    expect(match).toMatchObject({ page: 1, pages: 1, activeCount: 1, total: 1 });
    expect(match.workspaces.map((row) => row.id)).toEqual(["workspace-100"]);
    const deleted = await listUserWorkspacePage(database, "user-1", { query: "workspace 120" });
    expect(deleted).toMatchObject({ activeCount: 0, total: 1 });
    const other = await listUserWorkspacePage(database, "user-2", { query: "workspace 100" });
    expect(other.total).toBe(0);
    const literal = await listUserWorkspacePage(database, "user-1", { query: "%" });
    expect(literal.total).toBe(0);

    const result = await listUserWorkspacePage(database, "user-1", { page: 999 });

    expect(result).toMatchObject({
      page: 3,
      pageSize: 50,
      pages: 3,
      total: 121,
      totalCapped: false,
      activeCount: 120,
      activeCountCapped: false,
    });
    expect(result.workspaces).toHaveLength(21);
    expect(result.workspaces[0]).toMatchObject({ id: "workspace-100", role: "admin" });
    expect(result.workspaces.at(-1)).toMatchObject({
      id: "workspace-120",
      deletedAt: 100,
      recoverableUntil: 604_800_100,
    });
  });
});

describe("workspace creation authorization", () => {
  it("requires an active administrator membership on a non-purging workspace", async () => {
    await database.batch([
      database.prepare("DROP TABLE workspaces"),
      database.prepare("DROP TABLE memberships"),
      database.prepare("DROP TABLE retention_policies"),
      database.prepare(
        `CREATE TABLE telemetry_resource_sequences (
          kind TEXT PRIMARY KEY,
          value INTEGER NOT NULL
        )`,
      ),
      database.prepare(
        `CREATE TABLE workspaces (
          id TEXT PRIMARY KEY,
          telemetry_pk INTEGER NOT NULL,
          slug TEXT NOT NULL,
          name TEXT NOT NULL,
          default_dashboard_id TEXT,
          default_sampling_interval_seconds INTEGER NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          deleted_at INTEGER,
          purge_started_at INTEGER
        )`,
      ),
      database.prepare(
        `CREATE TABLE memberships (
          workspace_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          role TEXT NOT NULL,
          status TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )`,
      ),
      database.prepare(
        `CREATE TABLE dashboards (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          slug TEXT NOT NULL,
          name TEXT NOT NULL,
          description TEXT NOT NULL,
          visibility TEXT NOT NULL,
          created_by TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )`,
      ),
      database.prepare(
        `CREATE TABLE retention_policies (
          workspace_id TEXT PRIMARY KEY,
          raw_days INTEGER NOT NULL,
          rollup_5m_days INTEGER NOT NULL,
          rollup_1h_days INTEGER NOT NULL,
          event_days INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )`,
      ),
      database.prepare("INSERT INTO telemetry_resource_sequences VALUES ('workspace', 1)"),
      database.prepare(
        `INSERT INTO user VALUES
          ('admin-1', 'admin@example.com'),
          ('member-1', 'member@example.com'),
          ('suspended-admin', 'suspended@example.com'),
          ('purging-admin', 'purging@example.com')`,
      ),
      database.prepare(
        `INSERT INTO workspaces VALUES
          ('workspace-active', 1, 'operations', 'Operations', 'dash-1', 10, 1, 1, NULL, NULL),
          ('workspace-purging', 2, 'purging', 'Purging', 'dash-2', 10, 1, 1, 1, 2)`,
      ),
      database.prepare(
        `INSERT INTO memberships VALUES
          ('workspace-active', 'admin-1', 'admin', 'active', 1, 1),
          ('workspace-active', 'member-1', 'member', 'active', 1, 1),
          ('workspace-active', 'suspended-admin', 'admin', 'suspended', 1, 1),
          ('workspace-purging', 'purging-admin', 'admin', 'active', 1, 1)`,
      ),
    ]);

    const workspaceInput = {
      name: "Staging",
      slug: "staging-env",
      rawDays: 7,
      defaultSamplingIntervalSeconds: 10,
      dashboardVisibility: "private" as const,
    };

    for (const deniedUser of ["member-1", "suspended-admin", "purging-admin"]) {
      await expect(canUserCreateWorkspace(database, deniedUser)).resolves.toBe(false);
      await expect(createWorkspace(database, deniedUser, workspaceInput)).rejects.toMatchObject({
        status: 403,
      });
    }

    await expect(canUserCreateWorkspace(database, "admin-1")).resolves.toBe(true);
    await expect(createWorkspace(database, "admin-1", workspaceInput)).resolves.toMatchObject({
      slug: "staging-env",
    });
  });
});
