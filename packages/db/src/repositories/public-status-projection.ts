import {
  type MachineState,
  type MachineFlag,
  readMachineFlag,
  isPublicResourceSlug,
  publicStatusText,
  publicContainerState,
  publicContainerHealth,
} from "@alphaping/contracts";

import { resolveMachineState, type MachineContainerInventory } from "./machine-models.js";
import {
  resolveServiceState,
  type MonitorState,
  type ServiceTimelineBucket,
} from "./service-models.js";

export interface PublicMachineRow {
  id: string;
  public_slug: string;
  telemetry_pk: number;
  name: string;
  description: string;
  flag_country: string | null;
  flag_position: string;
  offline_after_seconds: number;
  maintenance_until: number | null;
  container_monitoring_enabled?: number;
  projection_profile: "summary" | "detailed";
}

export interface PublicMachineLatestRow {
  machine_pk: number;
  observed_at: number;
  received_at: number;
  state: string;
  cpu_permille: number;
  memory_used_bytes: number;
  memory_total_bytes: number;
  storage_used_bytes: number;
  storage_total_bytes: number;
  network_rx_bps: number;
  network_tx_bps: number;
  container_inventory_json: string | null;
}

export interface PublicContainerRow {
  id: string;
  machine_id: string;
  projection_profile: "summary" | "detailed";
}

export interface PublicStatusMachine {
  slug: string;
  name: string;
  description: string;
  flag: MachineFlag | null;
  state: MachineState;
  observedAt: number | null;
  cpuPermille: number | null;
  memoryUsedBytes: number | null;
  memoryTotalBytes: number | null;
  storageUsedBytes: number | null;
  storageTotalBytes: number | null;
  networkRxBps: number | null;
  networkTxBps: number | null;
  containers: readonly {
    name: string;
    state: string;
    health: string;
    cpuPermille: number | null;
    memoryUsedBytes: number | null;
  }[];
}

export interface PublicServiceRow {
  id: string;
  telemetry_pk: number;
  name: string;
  public_slug: string;
  description: string;
  maintenance_until?: number | null;
  projection_profile: "summary" | "detailed";
}

export interface PublicServiceLatestRow {
  service_pk: number;
  state: string;
  last_transition_at: number;
}

export interface PublicStatusBucketRow {
  resource_pk: number;
  bucket_start: number;
  state: string;
  availability_permille: number;
  latency_avg_ms: number | null;
}

export interface PublicStatusService {
  name: string;
  slug: string;
  description: string;
  state: MonitorState;
  lastCheckedAt: number | null;
  lastTransitionAt: number | null;
  availability24hPermille: number | null;
  timeline: readonly Omit<ServiceTimelineBucket, "summaryCode">[];
}

function normalizeState(value: string): MonitorState {
  if (value === "healthy" || value === "degraded" || value === "down" || value === "maintenance") {
    return value;
  }
  return "unknown";
}

export function projectPublicStatusMachine(input: {
  machine: PublicMachineRow;
  latest: PublicMachineLatestRow | undefined;
  inventory: MachineContainerInventory | null;
  publicContainers: readonly PublicContainerRow[];
  now: number;
}): PublicStatusMachine {
  if (
    !isPublicResourceSlug(input.machine.public_slug) ||
    input.machine.public_slug === input.machine.id
  )
    throw new Error("invalid_public_machine_slug");
  const detailed = input.machine.projection_profile === "detailed";
  const containersEnabled = input.machine.container_monitoring_enabled !== 0;
  const containerById = new Map(
    (containersEnabled ? (input.inventory?.containers ?? []) : []).map((container) => [
      container.id,
      container,
    ]),
  );
  return {
    slug: input.machine.public_slug,
    name: publicStatusText(input.machine.name, "Machine"),
    flag: readMachineFlag(input.machine.flag_country, input.machine.flag_position),
    description: detailed ? publicStatusText(input.machine.description) : "",
    state: resolveMachineState(input.machine, input.latest, input.now),
    observedAt: input.latest?.observed_at ?? null,
    cpuPermille: detailed ? (input.latest?.cpu_permille ?? null) : null,
    memoryUsedBytes: detailed ? (input.latest?.memory_used_bytes ?? null) : null,
    memoryTotalBytes: detailed ? (input.latest?.memory_total_bytes ?? null) : null,
    storageUsedBytes: detailed ? (input.latest?.storage_used_bytes ?? null) : null,
    storageTotalBytes: detailed ? (input.latest?.storage_total_bytes ?? null) : null,
    networkRxBps: detailed ? (input.latest?.network_rx_bps ?? null) : null,
    networkTxBps: detailed ? (input.latest?.network_tx_bps ?? null) : null,
    containers: input.publicContainers
      .flatMap((policy) => {
        const container = containerById.get(policy.id);
        if (!container) return [];
        const containerDetailed = policy.projection_profile === "detailed";
        return [
          {
            state: publicContainerState(container.state),
            health: publicContainerHealth(container.health),
            cpuPermille: containerDetailed ? container.cpuPermille : null,
            memoryUsedBytes: containerDetailed ? container.memoryUsedBytes : null,
          },
        ];
      })
      .map((container, index) => ({ ...container, name: `Container ${index + 1}` })),
  };
}

function stateRank(state: MonitorState): number {
  return { unknown: 0, healthy: 1, degraded: 2, down: 3, maintenance: 4 }[state];
}

function buildTimeline(
  servicePk: number,
  buckets: readonly PublicStatusBucketRow[],
  now: number,
): readonly Omit<ServiceTimelineBucket, "summaryCode">[] {
  const bucketMs = 30 * 60_000;
  const count = 48;
  const end = Math.floor(now / bucketMs) * bucketMs + bucketMs;
  const start = end - count * bucketMs;
  const timeline = Array.from({ length: count }, (_, index) => ({
    bucketStart: start + index * bucketMs,
    hasRows: false,
    state: "unknown" as MonitorState,
    availabilityTotal: 0,
    availabilityCount: 0,
    latencyTotal: 0,
    latencyCount: 0,
  }));
  for (const row of buckets) {
    if (row.resource_pk !== servicePk) continue;
    const index = Math.floor((row.bucket_start - start) / bucketMs);
    const bucket = timeline[index];
    if (!bucket || row.bucket_start >= end) continue;
    const candidate = normalizeState(row.state);
    if (!bucket.hasRows || stateRank(candidate) > stateRank(bucket.state)) {
      bucket.state = candidate;
    }
    bucket.hasRows = true;
    bucket.availabilityTotal += row.availability_permille;
    bucket.availabilityCount += 1;
    if (row.latency_avg_ms !== null) {
      bucket.latencyTotal += row.latency_avg_ms;
      bucket.latencyCount += 1;
    }
  }
  return timeline.map((bucket) => ({
    bucketStart: bucket.bucketStart,
    state: bucket.state,
    availabilityPermille:
      bucket.availabilityCount === 0
        ? null
        : Math.round(bucket.availabilityTotal / bucket.availabilityCount),
    latencyMs:
      bucket.latencyCount === 0 ? null : Math.round(bucket.latencyTotal / bucket.latencyCount),
  }));
}

export function projectPublicStatusService(input: {
  service: PublicServiceRow;
  latest: PublicServiceLatestRow | undefined;
  lastCheckedAt: number | null;
  buckets: readonly PublicStatusBucketRow[];
  now: number;
}): PublicStatusService {
  if (
    !isPublicResourceSlug(input.service.public_slug) ||
    input.service.public_slug === input.service.id
  )
    throw new Error("invalid_public_service_slug");
  const serviceBuckets = input.buckets.filter(
    (row) => row.resource_pk === input.service.telemetry_pk,
  );
  return {
    name: publicStatusText(input.service.name, "Service"),
    slug: input.service.public_slug,
    description:
      input.service.projection_profile === "detailed"
        ? publicStatusText(input.service.description)
        : "",
    state: resolveServiceState(input.service, input.latest, input.now),
    lastCheckedAt: input.lastCheckedAt,
    lastTransitionAt: input.latest?.last_transition_at ?? null,
    availability24hPermille:
      serviceBuckets.length === 0
        ? null
        : Math.round(
            serviceBuckets.reduce((sum, row) => sum + row.availability_permille, 0) /
              serviceBuckets.length,
          ),
    timeline: buildTimeline(input.service.telemetry_pk, serviceBuckets, input.now),
  };
}
