import type {
  PaginatedPublicStatusPage,
  PublicStatusOverallState as DbPublicStatusOverallState,
} from "@alphaping/db";

export const PUBLIC_MACHINE_PAGE_SIZE = 60;
export const PUBLIC_STATUS_SERVICE_PAGE_SIZE = 25;
export const PUBLIC_STATUS_MAX_SERVICE_PAGES = 8;

export type PublicStatusOverallState = DbPublicStatusOverallState;
export type PublicStatusView = PaginatedPublicStatusPage;

export function normalizePublicStatusServicePage(value: string | null): number {
  if (!value || !/^[1-9]\d*$/.test(value)) return 1;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? Math.min(parsed, PUBLIC_STATUS_MAX_SERVICE_PAGES) : 1;
}

export function splitPublicIncidents(incidents: PublicStatusView["incidents"]) {
  return {
    active: incidents.filter((incident) => incident.state !== "resolved"),
    resolved: incidents.filter((incident) => incident.state === "resolved"),
  };
}

export function machineHasIssue(state: PublicStatusView["machines"][number]["state"]) {
  return state === "degraded" || state === "down" || state === "offline";
}

type PublicMachine = PublicStatusView["machines"][number];
export const usageSorts = [
  { value: "cpu", label: "Highest CPU" },
  { value: "memory", label: "Highest memory %" },
  { value: "storage", label: "Highest storage %" },
  { value: "download", label: "Highest download" },
  { value: "upload", label: "Highest upload" },
] as const;

export function usageScore(machine: PublicMachine, sort: (typeof usageSorts)[number]["value"]) {
  switch (sort) {
    case "cpu":
      return machine.cpuPermille ?? -1;
    case "download":
      return machine.networkRxBps ?? -1;
    case "upload":
      return machine.networkTxBps ?? -1;
    case "memory":
      return machine.memoryTotalBytes && machine.memoryUsedBytes !== null
        ? machine.memoryUsedBytes / machine.memoryTotalBytes
        : -1;
    case "storage":
      return machine.storageTotalBytes && machine.storageUsedBytes !== null
        ? machine.storageUsedBytes / machine.storageTotalBytes
        : -1;
  }
}
