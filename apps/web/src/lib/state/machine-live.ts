import { readMachineFlag, parseHostPressure, type LiveViewerSnapshot } from "@alphaping/contracts";
import type { DashboardMachine } from "@alphaping/db";

export function mergeMachineLiveSnapshot(
  current: DashboardMachine,
  snapshot: LiveViewerSnapshot,
  maintenanceUntil: number | null = null,
  now = Date.now(),
): DashboardMachine {
  if (snapshot.observedAt <= (current.observedAt ?? 0)) return current;
  const nextState =
    maintenanceUntil !== null && maintenanceUntil > now
      ? "maintenance"
      : current.state === "offline" || current.state === "unknown"
        ? "healthy"
        : current.state;
  return {
    ...current,
    state: nextState,
    observedAt: snapshot.observedAt,
    cpuPermille: snapshot.cpuPermille,
    memoryUsedBytes: snapshot.memoryUsedBytes,
    memoryTotalBytes: snapshot.memoryTotalBytes,
    storageUsedBytes: snapshot.storageUsedBytes,
    storageTotalBytes: snapshot.storageTotalBytes,
    networkRxBps: snapshot.networkRxBps,
    networkTxBps: snapshot.networkTxBps,
    networkRxTotal: snapshot.networkRxTotal,
    networkTxTotal: snapshot.networkTxTotal,
    load1mMilli: snapshot.load1mMilli,
    uptimeSeconds: snapshot.uptimeSeconds,
    ...parseHostPressure(snapshot),
  };
}

export function mergeMachineDurableFallback(
  current: DashboardMachine,
  durable: DashboardMachine,
): DashboardMachine {
  if (durable.id !== current.id) return current;
  if ((durable.observedAt ?? 0) >= (current.observedAt ?? 0)) {
    return durable;
  }
  return {
    ...current,
    name: durable.name,
    labels: durable.labels,
    flag: durable.flag,
    state: durable.state,
    agentVersion: durable.agentVersion,
    platform: durable.platform,
    arch: durable.arch,
    containersEnabled: durable.containersEnabled,
  };
}

export interface MachineLiveTicket {
  url: string;
  ticket: string;
  topic: string;
  expiresAt: number;
}

export function liveReconnectCeiling(attempt: number): number {
  if (!Number.isSafeInteger(attempt) || attempt < 0) return 300_000;
  return Math.min(300_000, 1_000 * 2 ** Math.min(attempt, 9));
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseMachineLiveTicket(value: unknown, now = Date.now()): MachineLiveTicket {
  if (!isRecord(value)) throw new Error("invalid_live_ticket_response");
  let endpoint: URL;
  try {
    endpoint = new URL(typeof value.url === "string" ? value.url : "");
  } catch {
    throw new Error("invalid_live_ticket_response");
  }
  if (
    endpoint.protocol !== "wss:" ||
    endpoint.username !== "" ||
    endpoint.password !== "" ||
    endpoint.hash !== "" ||
    typeof value.ticket !== "string" ||
    value.ticket.length > 4_096 ||
    typeof value.topic !== "string" ||
    !/^machine:[1-9][0-9]{0,19}$/.test(value.topic) ||
    typeof value.expiresAt !== "number" ||
    !Number.isSafeInteger(value.expiresAt) ||
    value.expiresAt <= now
  ) {
    throw new Error("invalid_live_ticket_response");
  }
  return {
    url: endpoint.toString(),
    ticket: value.ticket,
    topic: value.topic,
    expiresAt: value.expiresAt,
  };
}

const machineStates = new Set<DashboardMachine["state"]>([
  "healthy",
  "degraded",
  "down",
  "offline",
  "maintenance",
  "unknown",
]);

function isMachineState(value: unknown): value is DashboardMachine["state"] {
  return typeof value === "string" && machineStates.has(value as DashboardMachine["state"]);
}

function metric(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function labels(value: unknown): Readonly<Record<string, string>> | null {
  if (!isRecord(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > 32) return null;
  const result: Record<string, string> = {};
  for (const [key, item] of entries) {
    if (key.length > 64 || typeof item !== "string" || item.length > 128) return null;
    result[key] = item;
  }
  return result;
}

export function parseMachineLiveFallback(value: unknown): DashboardMachine {
  if (!isRecord(value) || !isRecord(value.latest)) throw new Error("invalid_live_fallback");
  const latest = value.latest;
  const observedAt = latest.observedAt === null ? null : metric(latest.observedAt);
  const cpuPermille = metric(latest.cpuPermille);
  const memoryUsedBytes = metric(latest.memoryUsedBytes);
  const memoryTotalBytes = metric(latest.memoryTotalBytes);
  const storageUsedBytes = metric(latest.storageUsedBytes);
  const storageTotalBytes = metric(latest.storageTotalBytes);
  const networkRxBps = metric(latest.networkRxBps);
  const networkTxBps = metric(latest.networkTxBps);
  const networkRxTotal = metric(latest.networkRxTotal);
  const networkTxTotal = metric(latest.networkTxTotal);
  const load1mMilli = latest.load1mMilli === null ? null : metric(latest.load1mMilli);
  const uptimeSeconds = latest.uptimeSeconds === null ? null : metric(latest.uptimeSeconds);
  const machineLabels = labels(latest.labels);
  if (
    typeof latest.id !== "string" ||
    typeof latest.name !== "string" ||
    machineLabels === null ||
    !isMachineState(latest.state) ||
    (observedAt === null && latest.observedAt !== null) ||
    cpuPermille === null ||
    cpuPermille > 1_000 ||
    memoryUsedBytes === null ||
    memoryTotalBytes === null ||
    storageUsedBytes === null ||
    storageTotalBytes === null ||
    networkRxBps === null ||
    networkTxBps === null ||
    networkRxTotal === null ||
    networkTxTotal === null ||
    (load1mMilli === null && latest.load1mMilli !== null) ||
    (uptimeSeconds === null && latest.uptimeSeconds !== null) ||
    (latest.agentVersion !== null && typeof latest.agentVersion !== "string") ||
    (latest.platform !== null && typeof latest.platform !== "string") ||
    (latest.arch !== null && typeof latest.arch !== "string") ||
    typeof latest.containersEnabled !== "boolean"
  ) {
    throw new Error("invalid_live_fallback");
  }
  return {
    id: latest.id,
    name: latest.name,
    labels: machineLabels,
    flag: isRecord(latest.flag) ? readMachineFlag(latest.flag.country, latest.flag.position) : null,
    state: latest.state,
    observedAt,
    cpuPermille,
    memoryUsedBytes,
    memoryTotalBytes,
    storageUsedBytes,
    storageTotalBytes,
    networkRxBps,
    networkTxBps,
    networkRxTotal,
    networkTxTotal,
    load1mMilli,
    uptimeSeconds,
    ...parseHostPressure(latest),
    agentVersion: latest.agentVersion,
    platform: latest.platform,
    arch: latest.arch,
    containersEnabled: latest.containersEnabled,
  };
}
