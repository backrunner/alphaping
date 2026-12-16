import { parseHostPressure } from "@alphaping/contracts";
import { describe, expect, it } from "vitest";

import {
  liveReconnectCeiling,
  mergeMachineDurableFallback,
  mergeMachineLiveSnapshot,
  parseMachineLiveFallback,
  parseMachineLiveTicket,
} from "./machine-live.js";
import { formatLocalDateTimeInput, parseLocalDateTimeInput } from "#lib/utils/format.ts";

describe("machine live browser boundaries", () => {
  it("backs persistent outages off to the ticket refresh interval", () => {
    expect([0, 1, 5, 8, 9, 20].map(liveReconnectCeiling)).toEqual([
      1_000, 2_000, 32_000, 256_000, 300_000, 300_000,
    ]);
    expect(liveReconnectCeiling(-1)).toBe(300_000);
  });

  it("accepts bounded tickets and durable projections", () => {
    expect(
      parseMachineLiveTicket(
        {
          url: "wss://live.example.test/v1/live/workspace-1",
          ticket: "payload.signature",
          topic: "machine:7",
          expiresAt: 20_000,
        },
        10_000,
      ),
    ).toMatchObject({ topic: "machine:7" });
    expect(
      parseMachineLiveFallback({
        latest: {
          id: "machine-1",
          name: "Build runner",
          labels: { region: "sin" },
          state: "healthy",
          observedAt: 10_000,
          cpuPermille: 420,
          memoryUsedBytes: 2_048,
          memoryTotalBytes: 8_192,
          storageUsedBytes: 4_096,
          storageTotalBytes: 16_384,
          networkRxBps: 512,
          networkTxBps: 256,
          networkRxTotal: 65_536,
          networkTxTotal: 32_768,
          load1mMilli: 1_250,
          uptimeSeconds: 86_400,
          agentVersion: "0.1.0",
          platform: "linux",
          arch: "x86_64",
          containersEnabled: true,
        },
      }),
    ).toMatchObject({ state: "healthy", cpuPermille: 420, load1mMilli: 1_250 });
  });

  it("rejects plaintext sockets, expired tickets, and malformed metrics", () => {
    expect(() =>
      parseMachineLiveTicket(
        {
          url: "ws://live.example.test",
          ticket: "payload.signature",
          topic: "machine:7",
          expiresAt: 20_000,
        },
        10_000,
      ),
    ).toThrow("invalid_live_ticket_response");
    expect(() =>
      parseMachineLiveTicket(
        {
          url: "wss://live.example.test",
          ticket: "payload.signature",
          topic: "machine:7",
          expiresAt: 10_000,
        },
        10_000,
      ),
    ).toThrow("invalid_live_ticket_response");
    expect(() => parseMachineLiveFallback({ latest: { state: "healthy" } })).toThrow(
      "invalid_live_fallback",
    );
  });

  it("applies authoritative durable offline/maintenance states even after newer live snapshots and updates offline/unknown state on fresh live data", () => {
    const base = {
      id: "machine-1",
      name: "Build runner",
      labels: { region: "sin" },
      flag: null,
      state: "offline" as const,
      observedAt: 10_000,
      cpuPermille: 100,
      memoryUsedBytes: 1_024,
      memoryTotalBytes: 8_192,
      storageUsedBytes: 4_096,
      storageTotalBytes: 16_384,
      networkRxBps: 10,
      networkTxBps: 10,
      networkRxTotal: 100,
      networkTxTotal: 100,
      load1mMilli: 500,
      uptimeSeconds: 100,
      ...parseHostPressure({}),
      agentVersion: "0.1.0",
      platform: "linux",
      arch: "x86_64",
      containersEnabled: true,
    };
    const afterLive = mergeMachineLiveSnapshot(base, {
      type: "snapshot",
      topic: "machine:7",
      observedAt: 20_000,
      cpuPermille: 450,
      memoryUsedBytes: 2_048,
      memoryTotalBytes: 8_192,
      storageUsedBytes: 4_096,
      storageTotalBytes: 16_384,
      networkRxBps: 200,
      networkTxBps: 100,
      networkRxTotal: 2_000,
      networkTxTotal: 1_000,
      load1mMilli: 900,
      uptimeSeconds: 110,
      ...parseHostPressure({
        cpuStealPermille: 77,
        balloonBytes: 65536,
        virtioBalloonAttached: true,
      }),
    });
    expect(afterLive.state).toBe("healthy");
    expect(afterLive.observedAt).toBe(20_000);
    expect(afterLive.cpuPermille).toBe(450);
    expect(afterLive.cpuStealPermille).toBe(77);
    expect(afterLive.virtioBalloonAttached).toBe(true);

    const offlineDurable = mergeMachineDurableFallback(afterLive, {
      ...base,
      state: "offline",
      observedAt: 10_000,
      containersEnabled: false,
      flag: { country: "US", position: "after" },
    });
    expect(offlineDurable.flag).toEqual({ country: "US", position: "after" });
    expect(offlineDurable.state).toBe("offline");
    expect(offlineDurable.containersEnabled).toBe(false);
    expect(offlineDurable.observedAt).toBe(20_000);
    expect(offlineDurable.cpuPermille).toBe(450);

    const maintenanceLive = mergeMachineLiveSnapshot(
      { ...offlineDurable, state: "maintenance" },
      {
        type: "snapshot",
        topic: "machine:7",
        observedAt: 30_000,
        cpuPermille: 300,
        memoryUsedBytes: 2_048,
        memoryTotalBytes: 8_192,
        storageUsedBytes: 4_096,
        storageTotalBytes: 16_384,
        networkRxBps: 50,
        networkTxBps: 50,
        networkRxTotal: 2_500,
        networkTxTotal: 1_500,
        load1mMilli: 700,
        uptimeSeconds: 120,
        ...parseHostPressure({}),
      },
    );
    expect(maintenanceLive.state).toBe("maintenance");
    expect(maintenanceLive.observedAt).toBe(30_000);
    expect(maintenanceLive.balloonBytes).toBeNull();
  });

  it("formats datetime-local inputs with the target timestamp offset and parses optional seconds", () => {
    const timestamp = Date.UTC(2026, 6, 15, 18, 30, 0);
    const offset = new Date(timestamp).getTimezoneOffset();
    const formatted = formatLocalDateTimeInput(timestamp);
    expect(parseLocalDateTimeInput(formatted, offset)).toBe(timestamp);
    expect(parseLocalDateTimeInput(`${formatted}:45`, offset)).toBe(timestamp + 45_000);
    expect(parseLocalDateTimeInput("   ", offset)).toBeNull();
    expect(Number.isNaN(parseLocalDateTimeInput("2026-02-30T10:00", offset))).toBe(true);
  });
});
