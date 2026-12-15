import { describe, expect, it } from "vitest";

import {
  machineHasIssue,
  normalizePublicStatusServicePage,
  splitPublicIncidents,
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

  it("only flags offline, faulty or degraded machines in the issues filter", () => {
    const states = ["healthy", "degraded", "down", "offline", "unknown", "maintenance"] as const;
    expect(states.filter(machineHasIssue)).toEqual(["degraded", "down", "offline"]);
  });
});
