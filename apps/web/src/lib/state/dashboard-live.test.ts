import { afterEach, describe, expect, it, vi } from "vitest";
import { dashboardReading, publicMachine, watchDashboard } from "./dashboard-live.js";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("dashboard subscriptions", () => {
  it("applies an explicit public field list and retains durable policy and health", () => {
    const frame = {
      index: 0,
      observedAt: 55_000,
      cpuPermille: 400,
      memoryUsedBytes: 2,
      memoryTotalBytes: 10,
      storageUsedBytes: 3,
      storageTotalBytes: 15,
      networkRxBps: 21,
      networkTxBps: 20,
    };
    const { reading } = dashboardReading(
      JSON.stringify({ ...frame, cpuStealPermille: 4, networkRxTotal: 120, topic: "machine:2" }),
      ["one"],
      "public",
      55_000,
    );
    expect(reading.value).not.toHaveProperty("topic");
    expect(reading.value).not.toHaveProperty("networkRxTotal");
    expect(reading.value).not.toHaveProperty("cpuStealPermille");
    const machine = {
      ...frame,
      observedAt: 40_000,
      slug: "one",
      name: "one",
      flag: { country: "SG", position: "after" as const },
      description: "",
      state: "maintenance" as const,
      containers: [],
      cpuPermille: 200,
    };
    expect(publicMachine(machine, reading)).toMatchObject({
      cpuPermille: 400,
      state: "maintenance",
      flag: machine.flag,
    });
    expect(publicMachine({ ...machine, cpuPermille: null }, reading).cpuPermille).toBeNull();
    expect(publicMachine({ ...machine, observedAt: 57_000 }, reading).cpuPermille).toBe(200);
    expect(() => dashboardReading(JSON.stringify(frame), ["one"], "public", 80_000)).toThrow();
    expect(() => dashboardReading(JSON.stringify(frame), [], "public", 55_000)).toThrow();
    expect(() => dashboardReading(JSON.stringify(frame), ["one"], "member", 55_000)).toThrow();
  });

  it("does not start hidden and aborts a pending ticket without scheduling retries", async () => {
    vi.useFakeTimers();
    const state = { visibilityState: "hidden" };
    vi.stubGlobal("document", state);
    vi.stubGlobal("navigator", { onLine: true });
    const fetcher = vi.fn<typeof fetch>().mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    vi.stubGlobal("fetch", fetcher);
    const start = () => watchDashboard("/live-ticket", ["one"], "public", vi.fn());
    const hidden = start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetcher).not.toHaveBeenCalled();
    hidden();
    state.visibilityState = "visible";
    const stop = start();
    await vi.advanceTimersByTimeAsync(500);
    expect(fetcher).toHaveBeenCalledOnce();
    stop();
    expect(fetcher.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
