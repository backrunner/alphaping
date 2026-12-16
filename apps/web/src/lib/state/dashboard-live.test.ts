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

  it("switches viewport, detail and return tickets without accepting events from old sockets", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("document", { visibilityState: "visible" });
    vi.stubGlobal("navigator", { onLine: true });
    const requests: unknown[] = [];
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      requests.push(JSON.parse(String(init.body)));
      return Promise.resolve(
        Response.json({
          url: "wss://live.example.com/v1/dashboard",
          ticket: "test.ticket",
          expiresAt: Date.now() + 120_000,
        }),
      );
    });
    const sockets: TestSocket[] = [];
    class TestSocket {
      close = vi.fn();
      onmessage?: (event: { data: string }) => void;
      constructor() {
        sockets.push(this);
      }
      frame(index: number) {
        this.onmessage?.({ data: JSON.stringify({ index, observedAt: Date.now() }) });
      }
    }
    vi.stubGlobal("WebSocket", TestSocket);
    const received: string[] = [];
    const record = (id: string) => received.push(id);
    const stopList = watchDashboard("/live-ticket", ["one", "two"], "public", record);
    await vi.advanceTimersByTimeAsync(350);
    sockets[0]?.frame(0);
    stopList();
    const stopDetail = watchDashboard("/live-ticket", ["two"], "public", record, "detail");
    await vi.advanceTimersByTimeAsync(0);
    sockets[0]?.frame(0);
    sockets[1]?.frame(0);
    stopDetail();
    const stopReturn = watchDashboard("/live-ticket", ["one", "three"], "public", record);
    await vi.advanceTimersByTimeAsync(350);
    sockets[1]?.frame(0);
    sockets[2]?.frame(1);
    stopReturn();
    expect(requests).toEqual([["one", "two"], ["two"], ["one", "three"]]);
    expect(received).toEqual(["one", "two", "three"]);
    for (const socket of sockets) expect(socket.close).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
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
