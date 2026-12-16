import type {
  DashboardSnapshot,
  DashboardMachine,
  IncidentCenter,
  ServiceDetail,
} from "@alphaping/db";

export function overview({ summary }: DashboardSnapshot) {
  const { machines, online, impaired, offline, services, servicesDown, activeIncidents } = summary;
  return {
    machines,
    online,
    impaired,
    offline,
    machinesMayBeTruncated: machines >= 500,
    services,
    servicesDown,
    activeIncidents,
  };
}

export function machineStatus(machine: DashboardMachine) {
  const {
    id,
    name,
    state,
    observedAt,
    cpuPermille,
    memoryUsedBytes,
    memoryTotalBytes,
    storageUsedBytes,
    storageTotalBytes,
    networkRxBps,
    networkTxBps,
    uptimeSeconds,
  } = machine;
  return {
    id,
    name,
    state,
    observedAt,
    metrics:
      observedAt === null
        ? null
        : {
            cpuPermille,
            memoryUsedBytes,
            memoryTotalBytes,
            storageUsedBytes,
            storageTotalBytes,
            networkRxBps,
            networkTxBps,
            uptimeSeconds,
          },
  };
}

export function serviceStatus({ service, checks, checkPagination }: ServiceDetail) {
  const { id, name, state, lastCheckedAt, latencyMs, availability24hPermille } = service;
  return {
    id,
    name,
    state,
    lastCheckedAt,
    latencyMs,
    availability24hPermille,
    checkPage: checkPagination.page,
    checkPages: checkPagination.pages,
    checks: checks.map(({ kind, enabled, state, observedAt, latencyMs, consecutiveFailures }) => ({
      kind,
      enabled,
      state,
      observedAt,
      latencyMs,
      consecutiveFailures,
    })),
  };
}

export function incidentStatus(incidents: IncidentCenter["incidents"]) {
  return {
    incidents: incidents.map(
      ({ title, severity, state, startsAt, resolvedAt, affectedServices }) => ({
        title,
        severity,
        state,
        startsAt,
        resolvedAt,
        affectedServices: affectedServices.map(({ name, impact }) => ({ name, impact })),
      }),
    ),
  };
}
