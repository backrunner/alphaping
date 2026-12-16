import {
  parseSiteAppearance,
  type SiteAppearance,
  publicStatusAppearance,
  publicStatusText,
  publicIncidentState,
  isPublicWorkspaceSlug,
  isPublicResourceSlug,
} from "@alphaping/contracts";
import {
  projectPublicStatusMachine,
  projectPublicStatusService,
  type PublicContainerRow,
  type PublicMachineLatestRow,
  type PublicMachineRow,
  type PublicStatusMachine,
  type PublicServiceLatestRow,
  type PublicServiceRow,
  type PublicStatusBucketRow,
  type PublicStatusService,
} from "./public-status-projection.js";
import { readPublicMachineHistory, type PublicMachineHistory } from "./public-machine-history.js";
export type { PublicHistoryPoint, PublicMachineHistory } from "./public-machine-history.js";
import { queryEachInBatches, queryInBatches } from "./d1-query-batches.js";
import { loadLatestIncidentUpdates } from "./incident-updates.js";
import { parseContainerInventory } from "./machines.js";
import { resolveServiceState } from "./service-models.js";

const PUBLIC_INCIDENT_UPDATES_PER_INCIDENT_LIMIT = 20;
const PUBLIC_INCIDENT_UPDATES_GLOBAL_LIMIT = 200;
const INCIDENT_SERVICES_LIMIT = 20;

export {
  projectPublicStatusMachine,
  projectPublicStatusService,
} from "./public-status-projection.js";
export type { PublicStatusMachine, PublicStatusService } from "./public-status-projection.js";

interface PublicWorkspaceRow {
  id: string;
  name: string;
  slug: string;
  telemetry_pk: number;
  dashboard_id: string;
  dashboard_name: string;
  appearance_json: string;
}

interface CheckIdentityRow {
  telemetry_pk: number;
  service_id: string;
}

interface CheckLatestRow {
  check_pk: number;
  observed_at: number;
}

interface PublicContainerQueryRow extends PublicContainerRow {
  name_sort_key: string;
  id_sort_key: string;
}

interface IncidentRow {
  id: string;
  title: string;
  summary: string;
  severity: "minor" | "major" | "critical";
  state: "investigating" | "identified" | "monitoring" | "resolved";
  starts_at: number;
  resolved_at: number | null;
}

interface IncidentResourceRow {
  resource_type: string;
  incident_id: string;
  resource_id: string;
  impact: "degraded" | "down";
}

interface AnnouncementRow {
  title: string;
  body: string;
  severity: "info" | "maintenance" | "minor" | "major" | "critical";
  starts_at: number;
  expires_at: number;
}

export interface PublicStatusPage {
  workspace: { name: string; slug: string };
  dashboard: { name: string; appearance?: SiteAppearance };
  machines: readonly PublicStatusMachine[];
  services: readonly PublicStatusService[];
  incidents: readonly {
    id: string;
    title: string;
    summary: string;
    severity: IncidentRow["severity"];
    state: IncidentRow["state"];
    startsAt: number;
    resolvedAt: number | null;
    affectedServices: readonly { name: string; impact: "degraded" | "down" }[];
    updates: readonly { id: string; state: string; body: string; publishedAt: number }[];
  }[];
  announcements: readonly {
    id: string;
    title: string;
    body: string;
    severity: AnnouncementRow["severity"];
    startsAt: number;
    expiresAt: number;
  }[];
  updatedAt: number | null;
}

export type PublicStatusOverallState = "healthy" | "degraded" | "down" | "maintenance" | "unknown";

export interface PublicStatusServicePagination {
  page: number;
  pageSize: number;
  pageCount: number;
  total: number;
  from: number;
  to: number;
}

export interface PaginatedPublicStatusPage extends PublicStatusPage {
  overallState: PublicStatusOverallState;
  statusCounts?: Record<PublicStatusMachine["state"], number>;
  servicePagination: PublicStatusServicePagination;
}

export interface PublicStatusPageOptions {
  servicePage?: number;
  servicePageSize?: number;
}

export class PublicStatusNotFoundError extends Error {}
export class PublicStatusDataError extends Error {}

interface PublicMachineContextRow extends PublicMachineRow {
  workspace_id: string;
  workspace_name: string;
  workspace_slug: string;
  workspace_pk: number;
  dashboard_name: string;
  appearance_json: string;
}

interface PublicServiceContextRow extends PublicServiceRow {
  workspace_id: string;
  workspace_name: string;
  workspace_slug: string;
  workspace_pk: number;
  dashboard_name: string;
  appearance_json: string;
}

export interface PublicMachineStatusPage {
  workspace: { name: string; slug: string };
  dashboard: { name: string; appearance?: SiteAppearance };
  machine: PublicStatusMachine;
  history: PublicMachineHistory | null;
  updatedAt: number | null;
}

export interface PublicMachinesStatusPage {
  workspace: { name: string; slug: string };
  dashboard: { name: string; appearance?: SiteAppearance };
  machines: readonly PublicStatusMachine[];
  overallState: PublicStatusOverallState;
  updatedAt: number | null;
}

export interface PublicServiceStatusPage {
  workspace: { name: string; slug: string };
  dashboard: { name: string; appearance?: SiteAppearance };
  service: PublicStatusService;
  updatedAt: number | null;
}

function publicIdentity(name: string, slug: string, dashboard: string, appearance: string) {
  if (!isPublicWorkspaceSlug(slug)) throw new PublicStatusNotFoundError();
  return {
    workspace: { name: publicStatusText(name, "Status"), slug },
    dashboard: {
      name: publicStatusText(dashboard, "Status"),
      appearance: publicStatusAppearance(parseSiteAppearance(appearance)),
    },
  };
}

function placeholders(length: number): string {
  return Array.from({ length }, () => "?").join(", ");
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

// Compare even single-label hostnames inside D1. The configured endpoint
// itself must never enter a guest row, including the detailed projection.
const PUBLIC_MACHINE_COLUMNS = `m.id, m.public_slug, m.telemetry_pk,
  CASE WHEN length(trim(m.expected_host)) > 0
         AND instr(lower(m.name), lower(trim(m.expected_host))) > 0
       THEN '' ELSE m.name END AS name,
  CASE WHEN length(trim(m.expected_host)) > 0
         AND instr(lower(m.description), lower(trim(m.expected_host))) > 0
       THEN '' ELSE m.description END AS description,
  m.flag_country, m.flag_position, m.offline_after_seconds, m.maintenance_until, m.container_monitoring_enabled`;

async function listPublishedMachines(controlDb: D1Database, workspace: PublicWorkspaceRow) {
  return (
    await controlDb
      .prepare(
        `SELECT ${PUBLIC_MACHINE_COLUMNS},
                p.projection_profile
         FROM dashboard_resources dr
         JOIN machines m ON m.id = dr.resource_id AND m.workspace_id = ? AND m.deleted_at IS NULL
         JOIN resource_public_policies p
           ON p.workspace_id = m.workspace_id AND p.resource_type = 'machine'
          AND p.resource_id = m.id AND p.effect = 'allow'
         WHERE dr.dashboard_id = ? AND dr.resource_type = 'machine'
           AND dr.public_override != 'deny'
         ORDER BY dr.sort_order, m.name LIMIT 200`,
      )
      .bind(workspace.id, workspace.dashboard_id)
      .all<PublicMachineRow>()
  ).results;
}

async function listPublishedServices(controlDb: D1Database, workspace: PublicWorkspaceRow) {
  return (
    await controlDb
      .prepare(
        `SELECT s.id, s.telemetry_pk, s.name, s.public_slug, s.description, s.maintenance_until,
                p.projection_profile
     FROM dashboard_resources dr
     JOIN services s ON s.id = dr.resource_id AND s.workspace_id = ? AND s.deleted_at IS NULL
     JOIN resource_public_policies p
       ON p.workspace_id = s.workspace_id AND p.resource_type = 'service'
      AND p.resource_id = s.id AND p.effect = 'allow'
     WHERE dr.dashboard_id = ? AND dr.resource_type = 'service'
       AND s.public_slug IS NOT NULL AND dr.public_override != 'deny'
     ORDER BY dr.sort_order, s.name LIMIT 200`,
      )
      .bind(workspace.id, workspace.dashboard_id)
      .all<PublicServiceRow>()
  ).results;
}

// Search discovery uses exactly the same policy joins and resource caps as
// the overview. Do not enumerate workspaces or load telemetry for crawlers.
export async function loadPublicStatusIndex(
  controlDb: D1Database,
  slug: string,
  includeLinks: boolean,
) {
  if (!isPublicWorkspaceSlug(slug)) throw new PublicStatusNotFoundError();
  const workspace = await loadPublicWorkspace(controlDb, slug);
  const { indexing } = parseSiteAppearance(workspace.appearance_json);
  if (indexing !== "all" || !includeLinks) return { indexing, machines: [], services: [] };
  const [machines, services] = await Promise.all([
    listPublishedMachines(controlDb, workspace),
    listPublishedServices(controlDb, workspace),
  ]);
  function aliases(rows: readonly (PublicMachineRow | PublicServiceRow)[]) {
    return rows
      .filter((row) => isPublicResourceSlug(row.public_slug) && row.public_slug !== row.id)
      .map((row) => row.public_slug);
  }
  return { indexing, machines: aliases(machines), services: aliases(services) };
}

async function loadPublicMachineProjection(
  controlDb: D1Database,
  telemetryDb: D1Database,
  workspace: PublicWorkspaceRow,
  now: number,
): Promise<{
  machines: readonly PublicStatusMachine[];
  latest: readonly PublicMachineLatestRow[];
}> {
  const machines = await listPublishedMachines(controlDb, workspace);
  const machinePks = machines.map((machine) => machine.telemetry_pk);
  const containerMachineIds = machines
    .filter((machine) => machine.container_monitoring_enabled !== 0)
    .map((machine) => machine.id);
  const [latestMachines, publicContainerRows] = await Promise.all([
    queryInBatches<PublicMachineLatestRow, number>(telemetryDb, machinePks, (batch) =>
      telemetryDb
        .prepare(
          `SELECT machine_pk, observed_at, received_at, state, cpu_permille,
                    memory_used_bytes, memory_total_bytes, storage_used_bytes,
                    storage_total_bytes, network_rx_bps, network_tx_bps,
                    container_inventory_json
             FROM machine_latest WHERE workspace_pk = ?
               AND machine_pk IN (${placeholders(batch.length)})`,
        )
        .bind(workspace.telemetry_pk, ...batch),
    ),
    queryInBatches<PublicContainerQueryRow, string>(controlDb, containerMachineIds, (batch) =>
      controlDb
        .prepare(
          `SELECT c.id, c.machine_id, p.projection_profile,
                    hex(c.name) AS name_sort_key, hex(c.id) AS id_sort_key
             FROM containers c
             JOIN resource_public_policies p
               ON p.workspace_id = c.workspace_id AND p.resource_type = 'container'
              AND p.resource_id = c.id AND p.effect = 'allow'
             WHERE c.workspace_id = ? AND c.deleted_at IS NULL
               AND c.machine_id IN (${placeholders(batch.length)})
             ORDER BY c.name, c.id LIMIT 500`,
        )
        .bind(workspace.id, ...batch),
    ),
  ]);
  const publicContainers = publicContainerRows
    .sort(
      (left, right) =>
        compareText(left.name_sort_key, right.name_sort_key) ||
        compareText(left.id_sort_key, right.id_sort_key),
    )
    .slice(0, 500);
  const latestByMachine = new Map(latestMachines.map((latest) => [latest.machine_pk, latest]));
  const publicMachines = machines.map((machine) => {
    const latest = latestByMachine.get(machine.telemetry_pk);
    const containersEnabled = machine.container_monitoring_enabled !== 0;
    return projectPublicStatusMachine({
      machine,
      latest,
      inventory: containersEnabled
        ? parseContainerInventory(latest?.container_inventory_json ?? null)
        : null,
      publicContainers: containersEnabled
        ? publicContainers.filter((container) => container.machine_id === machine.id)
        : [],
      now,
    });
  });
  return { machines: publicMachines, latest: latestMachines };
}

async function loadPublicWorkspace(
  controlDb: D1Database,
  workspaceSlug: string,
): Promise<PublicWorkspaceRow> {
  const workspace = await controlDb
    .prepare(
      `SELECT w.id, w.name, w.slug, w.telemetry_pk, d.id AS dashboard_id,
            d.name AS dashboard_name, d.appearance_json
     FROM workspaces w JOIN dashboards d ON d.id = w.default_dashboard_id
     WHERE w.slug = ? AND w.deleted_at IS NULL AND d.deleted_at IS NULL
       AND d.visibility = 'public'`,
    )
    .bind(workspaceSlug)
    .first<PublicWorkspaceRow>();
  if (!workspace) throw new PublicStatusNotFoundError();
  return workspace;
}

export async function loadPublicMachinesStatusPage(
  controlDb: D1Database,
  telemetryDb: D1Database,
  workspaceSlug: string,
  now = Date.now(),
): Promise<PublicMachinesStatusPage> {
  const workspace = await loadPublicWorkspace(controlDb, workspaceSlug);
  const { machines, latest } = await loadPublicMachineProjection(
    controlDb,
    telemetryDb,
    workspace,
    now,
  );
  return {
    ...publicIdentity(
      workspace.name,
      workspace.slug,
      workspace.dashboard_name,
      workspace.appearance_json,
    ),
    machines,
    overallState: summarizePublicStatusState(machines.map((machine) => machine.state)),
    updatedAt: latest.reduce<number | null>(
      (latestAt, machine) => Math.max(latestAt ?? 0, machine.observed_at),
      null,
    ),
  };
}

export async function loadPublicMachineStatusPage(
  controlDb: D1Database,
  telemetryDb: D1Database,
  workspaceSlug: string,
  machineSlug: string,
  now = Date.now(),
  range: string | null = null,
): Promise<PublicMachineStatusPage> {
  if (!isPublicResourceSlug(machineSlug)) throw new PublicStatusNotFoundError();
  const machine = await controlDb
    .prepare(
      `SELECT w.id AS workspace_id, w.name AS workspace_name, w.slug AS workspace_slug,
              w.telemetry_pk AS workspace_pk, d.name AS dashboard_name, d.appearance_json,
              ${PUBLIC_MACHINE_COLUMNS},
              p.projection_profile
       FROM workspaces w
       JOIN dashboards d ON d.id = w.default_dashboard_id
       JOIN dashboard_resources dr ON dr.dashboard_id = d.id AND dr.resource_type = 'machine'
       JOIN machines m ON m.id = dr.resource_id AND m.workspace_id = w.id
       JOIN resource_public_policies p
         ON p.workspace_id = w.id AND p.resource_type = 'machine'
        AND p.resource_id = m.id AND p.effect = 'allow'
       WHERE w.slug = ? AND m.public_slug = ? AND w.deleted_at IS NULL AND d.deleted_at IS NULL
         AND d.visibility = 'public' AND m.deleted_at IS NULL AND dr.public_override != 'deny'
       LIMIT 1`,
    )
    .bind(workspaceSlug, machineSlug)
    .first<PublicMachineContextRow>();
  if (!machine) throw new PublicStatusNotFoundError();

  const containersEnabled = machine.container_monitoring_enabled !== 0;
  const [latest, publicContainers, history] = await Promise.all([
    telemetryDb
      .prepare(
        `SELECT machine_pk, observed_at, received_at, state, cpu_permille,
                memory_used_bytes, memory_total_bytes, storage_used_bytes,
                storage_total_bytes, network_rx_bps, network_tx_bps,
                container_inventory_json
         FROM machine_latest WHERE workspace_pk = ? AND machine_pk = ?`,
      )
      .bind(machine.workspace_pk, machine.telemetry_pk)
      .first<PublicMachineLatestRow>(),
    containersEnabled
      ? controlDb
          .prepare(
            `SELECT c.id, c.machine_id, p.projection_profile
             FROM containers c JOIN resource_public_policies p
               ON p.workspace_id = c.workspace_id AND p.resource_type = 'container'
              AND p.resource_id = c.id AND p.effect = 'allow'
             WHERE c.workspace_id = ? AND c.machine_id = ? AND c.deleted_at IS NULL
             ORDER BY c.name, c.id LIMIT 100`,
          )
          .bind(machine.workspace_id, machine.id)
          .all<PublicContainerRow>()
      : Promise.resolve({ results: [] as PublicContainerRow[] }),
    readPublicMachineHistory(telemetryDb, machine, now, range),
  ]);
  const projected = projectPublicStatusMachine({
    machine,
    latest: latest ?? undefined,
    inventory: containersEnabled
      ? parseContainerInventory(latest?.container_inventory_json ?? null)
      : null,
    publicContainers: publicContainers.results,
    now,
  });
  return {
    ...publicIdentity(
      machine.workspace_name,
      machine.workspace_slug,
      machine.dashboard_name,
      machine.appearance_json,
    ),
    machine: projected,
    history,
    updatedAt: projected.observedAt,
  };
}

export async function loadPublicServiceStatusPage(
  controlDb: D1Database,
  telemetryDb: D1Database,
  workspaceSlug: string,
  serviceSlug: string,
  now = Date.now(),
): Promise<PublicServiceStatusPage> {
  // Older bookmarks may use a human-readable slug. Never resolve an internal ID.
  const useAlias = isPublicResourceSlug(serviceSlug);
  if (!useAlias && (!/^[a-z0-9-]{1,64}$/.test(serviceSlug) || !publicStatusText(serviceSlug))) {
    throw new PublicStatusNotFoundError();
  }
  const service = await controlDb
    .prepare(
      `SELECT w.id AS workspace_id, w.name AS workspace_name, w.slug AS workspace_slug,
              w.telemetry_pk AS workspace_pk, d.name AS dashboard_name, d.appearance_json,
              s.id, s.telemetry_pk, s.name, s.public_slug, s.description, s.maintenance_until,
              p.projection_profile
       FROM workspaces w
       JOIN dashboards d ON d.id = w.default_dashboard_id
       JOIN dashboard_resources dr ON dr.dashboard_id = d.id AND dr.resource_type = 'service'
       JOIN services s ON s.id = dr.resource_id AND s.workspace_id = w.id
       JOIN resource_public_policies p
         ON p.workspace_id = w.id AND p.resource_type = 'service'
        AND p.resource_id = s.id AND p.effect = 'allow'
       WHERE w.slug = ? AND ${useAlias ? "s.public_slug = ?" : "s.slug = ? AND s.slug != s.id"}
         AND w.deleted_at IS NULL AND d.deleted_at IS NULL AND d.visibility = 'public'
         AND s.deleted_at IS NULL AND s.public_slug IS NOT NULL AND dr.public_override != 'deny'
       LIMIT 1`,
    )
    .bind(workspaceSlug, serviceSlug)
    .first<PublicServiceContextRow>();
  if (!service) throw new PublicStatusNotFoundError();

  const checks = await controlDb
    .prepare(
      `SELECT telemetry_pk, service_id FROM check_configs
       WHERE workspace_id = ? AND service_id = ? AND enabled = 1
       ORDER BY telemetry_pk LIMIT 1001`,
    )
    .bind(service.workspace_id, service.id)
    .all<CheckIdentityRow>();
  if (checks.results.length > 1_000) throw new PublicStatusDataError();
  const checkPks = checks.results.map((check) => check.telemetry_pk);
  const since = now - 24 * 60 * 60_000;
  const [latest, latestChecks, buckets] = await Promise.all([
    telemetryDb
      .prepare(
        `SELECT service_pk, state, last_transition_at FROM service_latest
         WHERE workspace_pk = ? AND service_pk = ?`,
      )
      .bind(service.workspace_pk, service.telemetry_pk)
      .first<PublicServiceLatestRow>(),
    queryInBatches<CheckLatestRow, number>(telemetryDb, checkPks, (batch) =>
      telemetryDb
        .prepare(
          `SELECT check_pk, observed_at FROM check_latest
           WHERE workspace_pk = ? AND check_pk IN (${placeholders(batch.length)})`,
        )
        .bind(service.workspace_pk, ...batch),
    ),
    telemetryDb
      .prepare(
        `SELECT resource_pk, bucket_start, state, availability_permille,
                latency_avg_ms
         FROM status_buckets WHERE workspace_pk = ? AND resource_type = 2
           AND resource_pk = ? AND bucket_seconds = 300 AND bucket_start >= ?
         ORDER BY bucket_start LIMIT 288`,
      )
      .bind(service.workspace_pk, service.telemetry_pk, since)
      .all<PublicStatusBucketRow>(),
  ]);
  const lastCheckedAt = latestChecks.reduce(
    (latestAt, check) => Math.max(latestAt, check.observed_at),
    0,
  );
  const projected = projectPublicStatusService({
    service,
    latest: latest ?? undefined,
    lastCheckedAt: lastCheckedAt === 0 ? null : lastCheckedAt,
    buckets: buckets.results,
    now,
  });
  return {
    ...publicIdentity(
      service.workspace_name,
      service.workspace_slug,
      service.dashboard_name,
      service.appearance_json,
    ),
    service: projected,
    updatedAt: projected.lastCheckedAt,
  };
}

export function buildPublicStatusServicePage<T>(
  services: readonly T[],
  requestedPage: number,
  requestedPageSize: number,
): { services: readonly T[]; pagination: PublicStatusServicePagination } {
  const pageSize =
    Number.isSafeInteger(requestedPageSize) && requestedPageSize > 0
      ? Math.min(requestedPageSize, 200)
      : 200;
  const total = services.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page =
    Number.isSafeInteger(requestedPage) && requestedPage > 0
      ? Math.min(requestedPage, pageCount)
      : 1;
  const offset = (page - 1) * pageSize;
  const to = Math.min(offset + pageSize, total);
  return {
    services: services.slice(offset, to),
    pagination: {
      page,
      pageSize,
      pageCount,
      total,
      from: total === 0 ? 0 : offset + 1,
      to,
    },
  };
}

export function summarizePublicStatusState(states: readonly string[]): PublicStatusOverallState {
  if (states.some((state) => state === "down" || state === "offline")) return "down";
  if (states.some((state) => state === "degraded")) return "degraded";
  if (states.some((state) => state === "maintenance")) return "maintenance";
  return states.length > 0 && states.every((state) => state === "healthy") ? "healthy" : "unknown";
}

export async function loadPublicStatusPage(
  controlDb: D1Database,
  telemetryDb: D1Database,
  workspaceSlug: string,
  now = Date.now(),
  options: PublicStatusPageOptions = {},
): Promise<PaginatedPublicStatusPage> {
  const workspace = await loadPublicWorkspace(controlDb, workspaceSlug);
  const { machines: publicMachines, latest: latestMachines } = await loadPublicMachineProjection(
    controlDb,
    telemetryDb,
    workspace,
    now,
  );
  const services = await listPublishedServices(controlDb, workspace);
  const servicePage = buildPublicStatusServicePage(
    services,
    options.servicePage ?? 1,
    options.servicePageSize ?? 200,
  );
  const pagedServices = servicePage.services;
  const servicePks = services.map((service) => service.telemetry_pk);
  const pagedServicePks = pagedServices.map((service) => service.telemetry_pk);
  const serviceIds = services.map((service) => service.id);
  const checks = await queryInBatches<CheckIdentityRow, string>(controlDb, serviceIds, (batch) =>
    controlDb
      .prepare(
        `SELECT telemetry_pk, service_id FROM check_configs
           WHERE workspace_id = ? AND enabled = 1
             AND service_id IN (${placeholders(batch.length)})`,
      )
      .bind(workspace.id, ...batch),
  );
  const checkPks = checks.map((check) => check.telemetry_pk);
  const since = now - 24 * 60 * 60_000;
  const [latestServices, latestChecks, buckets] = await Promise.all([
    queryInBatches<PublicServiceLatestRow, number>(telemetryDb, servicePks, (batch) =>
      telemetryDb
        .prepare(
          `SELECT service_pk, state, last_transition_at FROM service_latest
               WHERE workspace_pk = ? AND service_pk IN (${placeholders(batch.length)})`,
        )
        .bind(workspace.telemetry_pk, ...batch),
    ),
    queryInBatches<CheckLatestRow, number>(telemetryDb, checkPks, (batch) =>
      telemetryDb
        .prepare(
          `SELECT check_pk, observed_at FROM check_latest
                   WHERE workspace_pk = ? AND check_pk IN (${placeholders(batch.length)})`,
        )
        .bind(workspace.telemetry_pk, ...batch),
    ),
    queryInBatches<PublicStatusBucketRow, number>(telemetryDb, pagedServicePks, (batch) =>
      telemetryDb
        .prepare(
          `SELECT resource_pk, bucket_start, state, availability_permille,
                  latency_avg_ms
               FROM status_buckets WHERE workspace_pk = ? AND resource_type = 2
                 AND bucket_seconds = 300 AND resource_pk IN (${placeholders(batch.length)})
                 AND bucket_start >= ? ORDER BY bucket_start`,
        )
        .bind(workspace.telemetry_pk, ...batch, since),
    ),
  ]);
  const latestByService = new Map(latestServices.map((latest) => [latest.service_pk, latest]));
  const checkService = new Map(checks.map((check) => [check.telemetry_pk, check.service_id]));
  const lastCheckedByService = new Map<string, number>();
  for (const latest of latestChecks) {
    const serviceId = checkService.get(latest.check_pk);
    if (serviceId !== undefined) {
      lastCheckedByService.set(
        serviceId,
        Math.max(lastCheckedByService.get(serviceId) ?? 0, latest.observed_at),
      );
    }
  }
  const bucketsByService = new Map<number, PublicStatusBucketRow[]>();
  for (const bucket of buckets) {
    const serviceBuckets = bucketsByService.get(bucket.resource_pk) ?? [];
    serviceBuckets.push(bucket);
    bucketsByService.set(bucket.resource_pk, serviceBuckets);
  }
  const publicServices = pagedServices.map((service) =>
    projectPublicStatusService({
      service,
      latest: latestByService.get(service.telemetry_pk),
      lastCheckedAt: lastCheckedByService.get(service.id) ?? null,
      buckets: bucketsByService.get(service.telemetry_pk) ?? [],
      now,
    }),
  );

  const incidentCandidates = await queryInBatches<IncidentRow, string>(
    controlDb,
    serviceIds,
    (batch) =>
      controlDb
        .prepare(
          `SELECT DISTINCT i.id, i.title, i.summary, i.severity, i.state,
                i.starts_at, i.resolved_at
         FROM incidents i JOIN incident_resources ir ON ir.incident_id = i.id
         WHERE i.workspace_id = ? AND i.deleted_at IS NULL
           AND ir.resource_type = 'service' AND ir.resource_id IN (${placeholders(batch.length)})
           AND (i.state != 'resolved' OR i.resolved_at >= ?)
         ORDER BY i.starts_at DESC, i.id LIMIT 20`,
        )
        .bind(workspace.id, ...batch, now - 7 * 24 * 60 * 60_000),
  );
  const incidentRows = [...new Map(incidentCandidates.map((row) => [row.id, row])).values()]
    .sort((left, right) => right.starts_at - left.starts_at || compareText(left.id, right.id))
    .slice(0, 20);
  const incidentIds = incidentRows.map((incident) => incident.id);
  const [incidentResources, incidentUpdates] =
    incidentIds.length === 0
      ? [[], []]
      : await Promise.all([
          queryEachInBatches<IncidentResourceRow, string>(controlDb, incidentIds, (incidentId) =>
            controlDb
              .prepare(
                `SELECT incident_id, resource_type, resource_id, impact FROM incident_resources
                   WHERE incident_id = ?
                   ORDER BY resource_id LIMIT ${INCIDENT_SERVICES_LIMIT + 1}`,
              )
              .bind(incidentId),
          ),
          loadLatestIncidentUpdates(
            controlDb,
            incidentIds,
            PUBLIC_INCIDENT_UPDATES_PER_INCIDENT_LIMIT,
            PUBLIC_INCIDENT_UPDATES_GLOBAL_LIMIT,
            now,
          ),
        ]);
  const incidentResourceCounts = new Map<string, number>();
  for (const resource of incidentResources) {
    const count = (incidentResourceCounts.get(resource.incident_id) ?? 0) + 1;
    if (count > INCIDENT_SERVICES_LIMIT) throw new PublicStatusDataError();
    incidentResourceCounts.set(resource.incident_id, count);
  }
  const serviceNameById = new Map(services.map((service) => [service.id, service.name]));
  const announcements = (
    await controlDb
      .prepare(
        `SELECT title, body, severity, starts_at, expires_at FROM announcements
     WHERE workspace_id = ? AND visibility = 'public' AND deleted_at IS NULL
       AND starts_at <= ? AND expires_at > ?
     ORDER BY starts_at DESC LIMIT 20`,
      )
      .bind(workspace.id, now, now)
      .all<AnnouncementRow>()
  ).results;
  // A mixed incident can name a private resource even when its tag is omitted.
  const hiddenIncidents = new Set(
    incidentResources
      .filter(
        (resource) =>
          resource.resource_type !== "service" || !serviceNameById.has(resource.resource_id),
      )
      .map((resource) => resource.incident_id),
  );
  const incidents = incidentRows
    .filter(
      (incident) => incidentResourceCounts.has(incident.id) && !hiddenIncidents.has(incident.id),
    )
    .map((incident, index) => ({
      id: String(index),
      title: publicStatusText(incident.title, "Service incident"),
      summary: publicStatusText(incident.summary),
      severity: incident.severity,
      state: publicIncidentState(incident.state),
      startsAt: incident.starts_at,
      resolvedAt: incident.resolved_at,
      affectedServices: incidentResources
        .filter(
          (resource) =>
            resource.incident_id === incident.id && serviceNameById.has(resource.resource_id),
        )
        .map((resource) => ({
          name: publicStatusText(serviceNameById.get(resource.resource_id) ?? "", "Service"),
          impact: resource.impact,
        })),
      updates: incidentUpdates
        .filter((update) => update.incident_id === incident.id)
        .map((update, updateIndex) => ({
          id: String(updateIndex),
          state: publicIncidentState(update.state),
          body: publicStatusText(update.body),
          publishedAt: update.published_at ?? update.created_at,
        })),
    }));
  const serviceUpdatedAt = latestChecks.reduce<number | null>(
    (latest, check) => Math.max(latest ?? 0, check.observed_at),
    null,
  );
  const updatedAt = latestMachines.reduce<number | null>(
    (latest, machine) => Math.max(latest ?? 0, machine.observed_at),
    serviceUpdatedAt,
  );
  const states = [
    ...publicMachines.map((machine) => machine.state),
    ...services.map((service) =>
      resolveServiceState(service, latestByService.get(service.telemetry_pk), now),
    ),
  ];
  const statusCounts = { healthy: 0, degraded: 0, down: 0, offline: 0, maintenance: 0, unknown: 0 };
  for (const state of states) statusCounts[state] += 1;
  return {
    ...publicIdentity(
      workspace.name,
      workspace.slug,
      workspace.dashboard_name,
      workspace.appearance_json,
    ),
    machines: publicMachines,
    services: publicServices,
    incidents,
    announcements: announcements.map((announcement, index) => ({
      id: String(index),
      title: publicStatusText(announcement.title, "Announcement"),
      body: publicStatusText(announcement.body),
      severity: announcement.severity,
      startsAt: announcement.starts_at,
      expiresAt: announcement.expires_at,
    })),
    updatedAt,
    overallState: summarizePublicStatusState(states),
    statusCounts,
    servicePagination: servicePage.pagination,
  };
}

// Recheck publication at renewal. Never trust the profile or a database key from the browser.
export async function publicDashboardScope(
  db: D1Database,
  slug: string,
  aliases: readonly string[],
) {
  const workspace = await loadPublicWorkspace(db, slug);
  const rows = await db
    .prepare(
      `SELECT m.id,m.public_slug,m.telemetry_pk,p.projection_profile
    FROM machines m JOIN dashboard_resources dr ON dr.dashboard_id=? AND dr.resource_type='machine'
      AND dr.resource_id=m.id AND dr.public_override!='deny'
    JOIN resource_public_policies p ON p.workspace_id=m.workspace_id AND p.resource_type='machine'
      AND p.resource_id=m.id AND p.effect='allow'
    WHERE m.workspace_id=? AND m.deleted_at IS NULL AND m.public_slug IN (${aliases.map(() => "?").join(",")})`,
    )
    .bind(workspace.dashboard_id, workspace.id, ...aliases)
    .all<Pick<PublicMachineRow, "id" | "public_slug" | "telemetry_pk" | "projection_profile">>();
  const published = new Map(rows.results.map((row) => [row.public_slug, row]));
  return {
    workspaceId: workspace.id,
    subjectId: null,
    scopes: aliases.map((alias) => {
      const row = published.get(alias);
      if (!isPublicResourceSlug(alias) || !row || row.id === alias)
        throw new PublicStatusNotFoundError();
      return { machinePk: row.telemetry_pk, profile: row.projection_profile };
    }),
  };
}
