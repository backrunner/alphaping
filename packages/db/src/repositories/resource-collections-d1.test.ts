import { Miniflare } from "miniflare";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { loadDashboardSnapshot } from "./dashboard.js";
import { loadMachineCollection, loadMachineDetail, MachineNotFoundError } from "./machines.js";
import { loadMachineTraffic } from "./machine-traffic.js";
import {
  formatAssertionExpectedInput,
  loadServiceCollection,
  loadServiceDetail,
} from "./services.js";

let miniflare: Miniflare;
let controlDb: D1Database;
let telemetryDb: D1Database;

beforeEach(async () => {
  miniflare = new Miniflare({
    compatibilityDate: "2026-07-17",
    d1Databases: { CONTROL_DB: "resource-control-test", TELEMETRY_DB: "resource-data-test" },
    modules: true,
    script: "export default { fetch() { return new Response('ok'); } }",
  });
  controlDb = await miniflare.getD1Database("CONTROL_DB");
  telemetryDb = await miniflare.getD1Database("TELEMETRY_DB");
  await controlDb.batch([
    controlDb.prepare(
      `CREATE TABLE workspaces (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL,
        telemetry_pk INTEGER NOT NULL, deleted_at INTEGER
      )`,
    ),
    controlDb.prepare(
      `CREATE TABLE memberships (
        workspace_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL, status TEXT NOT NULL
      )`,
    ),
    controlDb.prepare(
      `CREATE TABLE resource_grants (
        workspace_id TEXT NOT NULL, subject_user_id TEXT NOT NULL, resource_type TEXT NOT NULL,
        resource_id TEXT NOT NULL, capability TEXT NOT NULL, effect TEXT NOT NULL
      )`,
    ),
    controlDb.prepare(
      `CREATE TABLE machines (
        id TEXT PRIMARY KEY, telemetry_pk INTEGER NOT NULL, workspace_id TEXT NOT NULL,
        name TEXT NOT NULL, description TEXT NOT NULL, expected_host TEXT, labels_json TEXT NOT NULL,
        sampling_interval_seconds INTEGER NOT NULL, report_interval_seconds INTEGER NOT NULL,
        offline_after_seconds INTEGER NOT NULL, container_monitoring_enabled INTEGER NOT NULL,
        maintenance_until INTEGER, desired_config_revision INTEGER NOT NULL,
        flag_country TEXT, flag_position TEXT NOT NULL DEFAULT 'before',
        billing_json TEXT, billing_revision INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL, deleted_at INTEGER
      )`,
    ),
    controlDb.prepare(
      `CREATE TABLE agents (
        id TEXT PRIMARY KEY, machine_id TEXT NOT NULL, status TEXT NOT NULL,
        agent_version TEXT NOT NULL, platform TEXT NOT NULL, arch TEXT NOT NULL,
        applied_config_revision INTEGER NOT NULL, hostname TEXT NOT NULL,
        os_name TEXT NOT NULL, os_version TEXT NOT NULL, kernel_version TEXT NOT NULL,
        created_at INTEGER NOT NULL, last_seen_at INTEGER
      )`,
    ),
    controlDb.prepare(
      `CREATE TABLE services (
        id TEXT PRIMARY KEY, telemetry_pk INTEGER NOT NULL, workspace_id TEXT NOT NULL,
        name TEXT NOT NULL, slug TEXT, description TEXT NOT NULL, maintenance_until INTEGER,
        created_at INTEGER NOT NULL, deleted_at INTEGER
      )`,
    ),
    controlDb.prepare(
      `CREATE TABLE check_configs (
        id TEXT PRIMARY KEY, telemetry_pk INTEGER NOT NULL, workspace_id TEXT NOT NULL,
        service_id TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL,
        executor_kind TEXT NOT NULL, executor_agent_id TEXT, enabled INTEGER NOT NULL,
        interval_seconds INTEGER NOT NULL, timeout_ms INTEGER NOT NULL, retry_count INTEGER NOT NULL,
        critical INTEGER NOT NULL, request_json TEXT NOT NULL, secret_refs_json TEXT NOT NULL,
        failure_confirmations INTEGER NOT NULL, recovery_confirmations INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      )`,
    ),
    controlDb.prepare(
      `CREATE TABLE check_assertions (
        id TEXT PRIMARY KEY, check_id TEXT NOT NULL, sort_order INTEGER NOT NULL,
        source TEXT NOT NULL, operator TEXT NOT NULL, selector TEXT,
        expected_json TEXT NOT NULL, severity TEXT NOT NULL
      )`,
    ),
    controlDb.prepare(
      `CREATE TABLE incidents (
        id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, state TEXT NOT NULL,
        starts_at INTEGER NOT NULL, deleted_at INTEGER
      )`,
    ),
    controlDb.prepare(
      `CREATE TABLE incident_resources (
        incident_id TEXT NOT NULL, resource_type TEXT NOT NULL, resource_id TEXT NOT NULL
      )`,
    ),
    controlDb.prepare(`CREATE TABLE state_events_placeholder (id TEXT PRIMARY KEY)`),
    controlDb.prepare(
      `CREATE TABLE resource_public_policies (
        workspace_id TEXT NOT NULL, resource_type TEXT NOT NULL,
        resource_id TEXT NOT NULL, effect TEXT NOT NULL
      )`,
    ),
    controlDb.prepare(
      `INSERT INTO workspaces VALUES ('workspace-1', 'Operations', 'operations', 1, NULL)`,
    ),
    controlDb.prepare(
      `INSERT INTO memberships VALUES
        ('workspace-1', 'admin-1', 'admin', 'active'),
        ('workspace-1', 'member-1', 'member', 'active')`,
    ),
    controlDb.prepare(
      `WITH RECURSIVE sequence(value) AS (
         VALUES (1) UNION ALL SELECT value + 1 FROM sequence WHERE value < 501
       )
       INSERT INTO machines
         (id, telemetry_pk, workspace_id, name, description, expected_host, labels_json,
          sampling_interval_seconds, report_interval_seconds, offline_after_seconds,
          container_monitoring_enabled, maintenance_until, desired_config_revision,
          created_at, deleted_at)
       SELECT printf('machine-%03d', value), value, 'workspace-1',
              printf('Machine %03d', value), '', NULL, '{}', 10, 60, 150, 0, NULL, 1, value, NULL
       FROM sequence`,
    ),
    controlDb.prepare(
      `WITH RECURSIVE sequence(value) AS (
         VALUES (1) UNION ALL SELECT value + 1 FROM sequence WHERE value < 501
       )
       INSERT INTO services
         (id, telemetry_pk, workspace_id, name, slug, description, maintenance_until,
          created_at, deleted_at)
       SELECT printf('service-%03d', value), 1000 + value, 'workspace-1',
              printf('Service %03d', value), printf('service-%03d', value), '', NULL, value, NULL
       FROM sequence`,
    ),
    controlDb.prepare(
      `INSERT INTO resource_grants VALUES
        ('workspace-1', 'member-1', 'machine', 'machine-501', 'view', 'allow'),
        ('workspace-1', 'member-1', 'machine', 'machine-500', 'manage', 'allow'),
        ('workspace-1', 'member-1', 'machine', 'machine-500', 'view', 'deny'),
        ('workspace-1', 'member-1', 'service', 'service-501', 'view', 'allow'),
        ('workspace-1', 'member-1', 'service', 'service-501', 'manage', 'allow'),
        ('workspace-1', 'member-1', 'service', 'service-501', 'manage', 'deny'),
        ('workspace-1', 'member-1', 'service', 'service-500', 'manage', 'allow'),
        ('workspace-1', 'member-1', 'service', 'service-500', 'view', 'deny')`,
    ),
  ]);
  await telemetryDb.batch([
    telemetryDb.prepare(
      `CREATE TABLE machine_latest (
        machine_pk INTEGER PRIMARY KEY, observed_at INTEGER NOT NULL, received_at INTEGER NOT NULL,
        state TEXT NOT NULL, cpu_permille INTEGER NOT NULL, memory_used_bytes INTEGER NOT NULL,
        memory_total_bytes INTEGER NOT NULL, storage_used_bytes INTEGER NOT NULL,
        storage_total_bytes INTEGER NOT NULL, network_rx_bps INTEGER NOT NULL,
        network_tx_bps INTEGER NOT NULL, network_rx_total INTEGER NOT NULL,
        network_tx_total INTEGER NOT NULL, load_1m_milli INTEGER, uptime_seconds INTEGER,
        cpu_steal_permille INTEGER, cpu_user_permille INTEGER, cpu_system_permille INTEGER, cpu_iowait_permille INTEGER,
        cpu_pressure_10s_permille INTEGER, cpu_steal_median_5m_permille INTEGER, balloon_bytes INTEGER, virtio_balloon_attached INTEGER,
        container_inventory_json TEXT, agent_id TEXT NOT NULL DEFAULT 'agent-1'
      )`,
    ),
    telemetryDb.prepare(
      `CREATE TABLE service_latest (
        service_pk INTEGER PRIMARY KEY, workspace_pk INTEGER NOT NULL, state TEXT NOT NULL,
        status_since INTEGER NOT NULL, reason_code TEXT NOT NULL,
        last_transition_at INTEGER NOT NULL
      )`,
    ),
    telemetryDb.prepare(
      `CREATE TABLE check_latest (
        check_pk INTEGER PRIMARY KEY, workspace_pk INTEGER NOT NULL, observed_at INTEGER NOT NULL,
        state TEXT NOT NULL, latency_ms INTEGER, failure_code TEXT, failure_summary TEXT,
        consecutive_failures INTEGER NOT NULL, consecutive_successes INTEGER NOT NULL,
        critical INTEGER NOT NULL
      )`,
    ),
    telemetryDb.prepare(
      `CREATE TABLE status_buckets (
        resource_type INTEGER NOT NULL, resource_pk INTEGER NOT NULL,
        workspace_pk INTEGER NOT NULL, bucket_start INTEGER NOT NULL,
        bucket_seconds INTEGER NOT NULL, state TEXT NOT NULL,
        availability_permille INTEGER NOT NULL, latency_avg_ms INTEGER,
        latency_max_ms INTEGER, summary_code TEXT NOT NULL
      )`,
    ),
    telemetryDb.prepare(
      `CREATE TABLE state_events (
        workspace_pk INTEGER NOT NULL, resource_type INTEGER NOT NULL,
        resource_pk INTEGER NOT NULL, occurred_at INTEGER NOT NULL,
        previous_state TEXT NOT NULL, current_state TEXT NOT NULL, reason_code TEXT NOT NULL
      )`,
    ),
  ]);
});

afterEach(async () => {
  await miniflare.dispose();
});

describe("authorized resource collection bounds", () => {
  it("keeps an explicit flag separate from the name for every authorized machine view", async () => {
    await controlDb
      .prepare(
        "UPDATE machines SET flag_country='JP', flag_position='after' WHERE id='machine-501'",
      )
      .run();
    const args = [controlDb, telemetryDb, "operations", "member-1"] as const;
    const [dashboard, list, detail] = await Promise.all([
      loadDashboardSnapshot(...args),
      loadMachineCollection(...args),
      loadMachineDetail(...args, "machine-501"),
    ]);
    for (const item of [dashboard.machines[0], list.machines[0], detail.machine, detail.latest]) {
      expect(item).toMatchObject({
        name: "Machine 501",
        flag: { country: "JP", position: "after" },
      });
    }
  });

  it("only exposes billing and quota usage to managers, with deny precedence", async () => {
    const machineId = "machine-501";
    const billing = { price: "12.355", currency: "KWD", trafficLimit: "1.5", trafficUnit: "TB" };
    await controlDb
      .prepare("UPDATE machines SET billing_json=? WHERE id=?")
      .bind(JSON.stringify(billing), machineId)
      .run();
    const list = async (user: string) =>
      (
        await loadMachineCollection(controlDb, telemetryDb, "operations", user, undefined, {
          query: "501",
        })
      ).machines[0];
    const detail = (user: string) =>
      loadMachineDetail(controlDb, telemetryDb, "operations", user, machineId);
    const traffic = (user: string) =>
      loadMachineTraffic(controlDb, telemetryDb, "operations", user, machineId);
    expect((await list("admin-1"))?.billing).toMatchObject(billing);
    expect((await detail("admin-1")).billing).toMatchObject(billing);
    expect(await list("member-1")).not.toHaveProperty("billing");
    expect(await detail("member-1")).not.toHaveProperty("billing");
    await expect(traffic("member-1")).rejects.toThrow(MachineNotFoundError);
    await controlDb
      .prepare(
        "INSERT INTO resource_grants VALUES ('workspace-1','member-1','machine','machine-501','manage','allow')",
      )
      .run();
    expect((await list("member-1"))?.billing).toMatchObject(billing);
    expect((await detail("member-1")).billing).toMatchObject(billing);
    await controlDb
      .prepare(
        "UPDATE resource_grants SET effect='deny' WHERE capability='manage' AND resource_id='machine-501'",
      )
      .run();
    expect(await list("member-1")).not.toHaveProperty("billing");
    expect(await detail("member-1")).not.toHaveProperty("billing");
    await expect(traffic("member-1")).rejects.toThrow(MachineNotFoundError);
  });

  it("sums closed buckets within the UTC period, recovers gaps and skips overlapping or foreign rows", async () => {
    const start = Date.parse("2026-11-01");
    const hour = 3600000;
    const now = start + 2 * hour + 300000;
    const usage = () =>
      loadMachineTraffic(controlDb, telemetryDb, "operations", "member-1", "machine-501", now);
    await controlDb.batch([
      controlDb.prepare(
        "INSERT INTO resource_grants VALUES ('workspace-1','member-1','machine','machine-501','manage','allow')",
      ),
      controlDb.prepare(
        `UPDATE machines SET billing_json='{"trafficLimit":"1.5","trafficUnit":"GB"}' WHERE id='machine-501'`,
      ),
    ]);
    for (const table of ["machine_rollups_1h", "machine_rollups_5m"]) {
      await telemetryDb
        .prepare(
          `CREATE TABLE ${table} (machine_pk INTEGER,workspace_pk INTEGER,bucket_start INTEGER,
        sample_count INTEGER,network_rx_bytes INTEGER,network_tx_bytes INTEGER,PRIMARY KEY(machine_pk,bucket_start)) WITHOUT ROWID`,
        )
        .run();
    }
    expect(await usage()).toMatchObject({ through: null, partial: true });
    await telemetryDb.batch([
      telemetryDb.prepare(`INSERT INTO machine_rollups_1h VALUES
       (501,1,${start - hour},360,9000,9000), (501,1,${start},360,100,200),
       (500,1,${start + hour},360,9000,9000), (501,1,${start + 2 * hour},360,9000,9000)`),
      telemetryDb.prepare(`INSERT INTO machine_rollups_5m VALUES
       (501,1,${start},30,50,50), (501,1,${start + hour},30,5,10),
       (501,2,${start + hour + 300000},30,9000,9000), (501,1,${start + 2 * hour},30,1,2),
       (501,1,${now},30,9000,9000)`),
    ]);
    expect(await usage()).toEqual({
      revision: 0,
      start,
      end: Date.parse("2026-12-01"),
      through: now,
      partial: true,
      downloaded: 106,
      uploaded: 212,
    });
    await telemetryDb
      .prepare(`INSERT INTO machine_rollups_1h VALUES (501,1,${start + hour},360,30,40)`)
      .run();
    expect(await usage()).toMatchObject({
      through: now,
      partial: false,
      downloaded: 131,
      uploaded: 242,
    });
  });

  it("loads at most 300 history buckets after prioritizing the ten dashboard services", async () => {
    const now = 30 * 300_000;
    await telemetryDb.batch([
      telemetryDb.prepare(`CREATE UNIQUE INDEX status_bucket_lookup ON status_buckets
        (resource_type, resource_pk, bucket_seconds, bucket_start)`),
      telemetryDb.prepare(`INSERT INTO service_latest VALUES (1450, 1, 'down', 0, '', 0)`),
      telemetryDb.prepare(`WITH RECURSIVE services(pk) AS (
          VALUES (1001) UNION ALL SELECT pk + 1 FROM services WHERE pk < 1501
        ), buckets(time) AS (
          VALUES (-300000) UNION ALL SELECT time + 300000 FROM buckets WHERE time < 9000000
        )
        INSERT INTO status_buckets
        SELECT 2, pk, 1, time, 300, 'healthy', 1000, NULL, NULL, '' FROM services, buckets`),
    ]);
    let historyRows = 0;
    const measuredDb = {
      prepare: (sql: string) => telemetryDb.prepare(sql),
      batch: async <T>(statements: D1PreparedStatement[]) => {
        const results = await telemetryDb.batch<T>(statements);
        for (const result of results) {
          historyRows += result.results.filter(
            (row) => row && typeof row === "object" && "bucket_start" in row,
          ).length;
        }
        return results;
      },
    } as D1Database;
    const dashboard = await loadDashboardSnapshot(
      controlDb,
      measuredDb,
      "operations",
      "admin-1",
      now,
    );
    expect(dashboard.summary.services).toBe(500);
    expect(dashboard.summary.servicesDown).toBe(1);
    expect(dashboard.services).toHaveLength(10);
    expect(dashboard.services[0]?.id).toBe("service-450");
    expect(historyRows).toBe(300);
    expect(
      dashboard.services.every(
        (service) =>
          service.timeline.length === 30 &&
          service.timeline.every(
            (bucket) =>
              bucket.state === "healthy" && bucket.bucketStart >= 0 && bucket.bucketStart < now,
          ),
      ),
    ).toBe(true);
  });

  it("paginates in both directions and searches beyond the first 500 authorized machines", async () => {
    const first = await loadMachineCollection(controlDb, telemetryDb, "operations", "admin-1");
    expect(first.machines).toHaveLength(500);
    const last = await loadMachineCollection(
      controlDb,
      telemetryDb,
      "operations",
      "admin-1",
      undefined,
      { cursor: first.pagination.nextCursor },
    );
    expect(last.machines.map((row) => row.id)).toEqual(["machine-501"]);
    expect(last.pagination.nextCursor).toBeNull();
    const prev = await loadMachineCollection(
      controlDb,
      telemetryDb,
      "operations",
      "admin-1",
      undefined,
      { cursor: last.pagination.previousCursor, direction: "before" },
    );
    expect(prev.machines).toEqual(first.machines);
    const match = await loadMachineCollection(
      controlDb,
      telemetryDb,
      "operations",
      "admin-1",
      undefined,
      { query: "MACHINE 501", cursor: "invalid" },
    );
    expect(match.machines.map((row) => row.id)).toEqual(["machine-501"]);
    const filtered = await loadMachineCollection(
      controlDb,
      telemetryDb,
      "operations",
      "member-1",
      undefined,
      { query: "Machine 500" },
    );
    expect(filtered.machines).toHaveLength(0);
  });

  it("applies machine and service visibility before collection limits", async () => {
    const [machines, services] = await Promise.all([
      loadMachineCollection(controlDb, telemetryDb, "operations", "member-1"),
      loadServiceCollection(controlDb, telemetryDb, "operations", "member-1"),
    ]);

    expect(machines.machines.map((machine) => machine.id)).toEqual(["machine-501"]);
    expect(services.services.map((service) => service.id)).toEqual(["service-501"]);
  });

  it("keeps authorized resources outside workspace-wide limits on the dashboard", async () => {
    const dashboard = await loadDashboardSnapshot(controlDb, telemetryDb, "operations", "member-1");

    expect(dashboard.summary.machines).toBe(1);
    expect(dashboard.summary.services).toBe(1);
    expect(dashboard.machines.map((machine) => machine.id)).toEqual(["machine-501"]);
    expect(dashboard.services.map((service) => service.id)).toEqual(["service-501"]);
  });

  it("loads an authorized service detail by ID beyond the collection limit", async () => {
    await controlDb.batch(
      Array.from({ length: 51 }, (_, index) =>
        controlDb
          .prepare(
            `INSERT INTO check_configs
             (id, telemetry_pk, workspace_id, service_id, name, kind, executor_kind,
              executor_agent_id, enabled, interval_seconds, timeout_ms, retry_count, critical,
              request_json, secret_refs_json, failure_confirmations, recovery_confirmations, created_at)
             VALUES (?, ?, 'workspace-1', 'service-501', ?, 'http', 'cloudflare', NULL,
                     1, 60, 5000, 0, 0, '{"url":"https://example.com"}', '{}', 1, 1, ?)`,
          )
          .bind(`check-${index + 1}`, 2000 + index, `Check ${index + 1}`, index + 1),
      ),
    );
    const detail = await loadServiceDetail(
      controlDb,
      telemetryDb,
      "operations",
      "member-1",
      "service-501",
    );

    expect(detail.service.id).toBe("service-501");
    expect(detail.service.canManage).toBe(false);
    expect(detail.checks).toHaveLength(50);
    expect(detail.checkPagination).toEqual({ page: 1, pages: 2, total: 51 });

    await controlDb
      .prepare(
        `INSERT INTO check_assertions
         VALUES ('assertion-51', 'check-51', 0, 'body', 'contains', NULL, '"ready"', 'down')`,
      )
      .run();

    const secondPage = await loadServiceDetail(
      controlDb,
      telemetryDb,
      "operations",
      "admin-1",
      "service-501",
      Date.now(),
      { checkPage: 2 },
    );
    expect(secondPage.checks).toHaveLength(1);
    expect(secondPage.checks[0]?.id).toBe("check-51");
    expect(secondPage.checks[0]?.editConfiguration?.assertions).toHaveLength(1);
    expect(secondPage.checkPagination.page).toBe(2);
  });

  it("preserves JSONPath equals literals losslessly and clears expired service maintenance and disabled container inventory", async () => {
    for (const literal of ["null", '"123"', "123", "true", '"true"']) {
      expect(formatAssertionExpectedInput("jsonpath", "equals", literal)).toBe(literal);
    }
    expect(formatAssertionExpectedInput("body", "contains", '"ready"')).toBe("ready");

    await controlDb.batch([
      controlDb.prepare(
        `CREATE TABLE agent_commands (
          id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, type TEXT NOT NULL, state TEXT NOT NULL,
          result_code TEXT, created_at INTEGER NOT NULL, completed_at INTEGER
        )`,
      ),
      controlDb.prepare(`UPDATE services SET maintenance_until = 1000 WHERE id = 'service-501'`),
    ]);
    await telemetryDb.batch([
      telemetryDb.prepare(
        `INSERT INTO service_latest VALUES (1501, 1, 'maintenance', 500, 'maintenance_window', 500)`,
      ),
      telemetryDb
        .prepare(
          `INSERT INTO machine_latest
            (machine_pk, observed_at, received_at, state, cpu_permille, memory_used_bytes,
             memory_total_bytes, storage_used_bytes, storage_total_bytes, network_rx_bps,
             network_tx_bps, network_rx_total, network_tx_total, load_1m_milli, uptime_seconds,
             container_inventory_json, agent_id)
           VALUES (501, 1000, 1000, 'healthy', 100, 100, 1000, 100, 1000, 0, 0, 0, 0, 0, 10, ?, 'agent-1')`,
        )
        .bind(
          JSON.stringify({
            observedAt: 1000,
            runtimes: [
              {
                kind: "docker",
                instance: "default",
                availability: "error",
                version: "",
                detailCode: "stale_runtime_error",
              },
            ],
            containers: [
              {
                id: "0123456789abcdef0123456789abcdef",
                runtime: "docker",
                runtimeInstance: "default",
                name: "stale",
                image: "example/stale:1",
                state: "running",
                health: "healthy",
                startedAt: 100,
                restartCount: 0,
                cpuPermille: 10,
                memoryUsedBytes: 10,
                memoryLimitBytes: 100,
                networkRxBps: 0,
                networkTxBps: 0,
                ports: [],
              },
            ],
          }),
        ),
    ]);

    const activeMaintenance = await loadServiceDetail(
      controlDb,
      telemetryDb,
      "operations",
      "admin-1",
      "service-501",
      500,
    );
    expect(activeMaintenance.service.state).toBe("maintenance");

    const expiredMaintenance = await loadServiceDetail(
      controlDb,
      telemetryDb,
      "operations",
      "admin-1",
      "service-501",
      2_000,
    );
    expect(expiredMaintenance.service.state).toBe("unknown");

    const machineDetail = await loadMachineDetail(
      controlDb,
      telemetryDb,
      "operations",
      "admin-1",
      "machine-501",
      1_500,
    );
    expect(machineDetail.machine.containersEnabled).toBe(false);
    expect(machineDetail.containerInventory).toBeNull();
    expect(machineDetail.lastError).toBeNull();
  });
});
