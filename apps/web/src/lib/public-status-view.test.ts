import { describe, expect, it } from "vitest";

import {
  machineHasIssue,
  normalizePublicStatusServicePage,
  splitPublicIncidents,
  usageScore,
  usageSorts,
  type PublicStatusView,
} from "./public-status-view.js";

describe("public status view", () => {
  it("normalizes invalid and excessive page parameters", () => {
    expect(normalizePublicStatusServicePage(null)).toBe(1);
    expect(normalizePublicStatusServicePage("0")).toBe(1);
    expect(normalizePublicStatusServicePage("2.5")).toBe(1);
    expect(normalizePublicStatusServicePage("2")).toBe(2);
    expect(normalizePublicStatusServicePage("999")).toBe(8);
  });

  it("keeps recovered incidents out of the active count without changing publication order", () => {
    const incident = (
      id: string,
      state: PublicStatusView["incidents"][number]["state"],
    ): PublicStatusView["incidents"][number] => ({
      id,
      state,
      title: "Latency",
      summary: "",
      severity: "minor",
      startsAt: 1,
      resolvedAt: state === "resolved" ? 2 : null,
      affectedServices: [],
      updates: [],
    });
    const monitoring = incident("1", "monitoring");
    const resolved = incident("2", "resolved");
    const identified = incident("3", "identified");
    const investigating = incident("4", "investigating");
    expect(splitPublicIncidents([monitoring, resolved, identified, investigating])).toEqual({
      active: [monitoring, identified, investigating],
      resolved: [resolved],
    });
    expect(splitPublicIncidents([resolved]).active).toEqual([]);
  });

  it("compares capacities by ratio, with unpublished values below a measured zero", () => {
    const sample = {
      name: "Machine",
      flag: null,
      slug: "a".repeat(32),
      state: "healthy" as const,
      description: "",
      containers: [],
      observedAt: 1,
      cpuPermille: 0,
      memoryUsedBytes: 0,
      memoryTotalBytes: 500,
      storageUsedBytes: 0,
      storageTotalBytes: 1000,
      networkRxBps: 0,
      networkTxBps: 0,
    };
    for (const { value } of usageSorts) {
      const hidden = {
        ...sample,
        cpuPermille: null,
        memoryUsedBytes: null,
        storageUsedBytes: null,
        networkRxBps: null,
        networkTxBps: null,
      };
      expect(usageScore(hidden, value)).toBeLessThan(usageScore(sample, value));
    }
    expect(usageScore({ ...sample, memoryUsedBytes: 400 }, "memory")).toBeGreaterThan(
      usageScore({ ...sample, memoryUsedBytes: 500, memoryTotalBytes: 1000 }, "memory"),
    );
    expect(usageScore({ ...sample, storageTotalBytes: 0 }, "storage")).toBe(-1);
  });

  it("only flags offline, faulty or degraded machines in the issues filter", () => {
    const states = ["healthy", "degraded", "down", "offline", "unknown", "maintenance"] as const;
    expect(states.filter(machineHasIssue)).toEqual(["degraded", "down", "offline"]);
  });
});
