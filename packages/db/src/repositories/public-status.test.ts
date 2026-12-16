import { describe, expect, it } from "vitest";

import {
  buildPublicStatusServicePage,
  projectPublicStatusMachine,
  projectPublicStatusService,
  summarizePublicStatusState,
} from "./public-status.js";

describe("public status projection", () => {
  it("bounds service details to the requested page and clamps excessive pages", () => {
    const services = Array.from({ length: 30 }, (_, index) => `Service ${index + 1}`);
    const first = buildPublicStatusServicePage(services, 1, 25);
    expect(first.services).toHaveLength(25);
    expect(first.services.at(-1)).toBe("Service 25");
    expect(first.pagination).toEqual({
      page: 1,
      pageSize: 25,
      pageCount: 2,
      total: 30,
      from: 1,
      to: 25,
    });

    const excessive = buildPublicStatusServicePage(services, 8, 25);
    expect(excessive.services).toEqual([
      "Service 26",
      "Service 27",
      "Service 28",
      "Service 29",
      "Service 30",
    ]);
    expect(excessive.pagination).toMatchObject({ page: 2, from: 26, to: 30 });

    expect(buildPublicStatusServicePage([], 3, 25).pagination).toEqual({
      page: 1,
      pageSize: 25,
      pageCount: 1,
      total: 0,
      from: 0,
      to: 0,
    });
  });

  it("summarizes all resource states with failure precedence", () => {
    expect(summarizePublicStatusState([])).toBe("unknown");
    expect(summarizePublicStatusState(["healthy", "healthy"])).toBe("healthy");
    expect(summarizePublicStatusState(["healthy", "unknown"])).toBe("unknown");
    expect(summarizePublicStatusState(["maintenance", "degraded"])).toBe("degraded");
    expect(summarizePublicStatusState(["maintenance", "offline"])).toBe("down");
  });

  it("contains only public service status fields", () => {
    const projected = projectPublicStatusService({
      service: {
        id: "service-internal-id",
        telemetry_pk: 7,
        name: "Public API",
        public_slug: "a".repeat(32),
        description: "Customer API",
        projection_profile: "detailed",
      },
      latest: {
        service_pk: 7,
        state: "healthy",
        last_transition_at: 100,
      },
      lastCheckedAt: 200,
      buckets: [],
      now: 300,
    });
    expect(Object.keys(projected).sort()).toEqual([
      "availability24hPermille",
      "description",
      "lastCheckedAt",
      "lastTransitionAt",
      "name",
      "slug",
      "state",
      "timeline",
    ]);
    expect(JSON.stringify(projected)).not.toContain("service-internal-id");
    for (const sensitive of ["url", "header", "payload", "agent", "diagnostic", "secret"]) {
      expect(JSON.stringify(projected).toLowerCase()).not.toContain(sensitive);
    }
  });

  it("aggregates each service timeline in one pass without mixing resources", () => {
    const halfHourMs = 30 * 60_000;
    const fiveMinutesMs = 5 * 60_000;
    const timelineStart = halfHourMs;
    const projected = projectPublicStatusService({
      service: {
        id: "service-7",
        telemetry_pk: 7,
        name: "Public API",
        public_slug: "a".repeat(32),
        description: "Customer API",
        projection_profile: "summary",
      },
      latest: undefined,
      lastCheckedAt: null,
      buckets: [
        {
          resource_pk: 7,
          bucket_start: timelineStart,
          state: "healthy",
          availability_permille: 1_000,
          latency_avg_ms: 10,
        },
        {
          resource_pk: 8,
          bucket_start: timelineStart,
          state: "down",
          availability_permille: 0,
          latency_avg_ms: 999,
        },
        {
          resource_pk: 7,
          bucket_start: timelineStart + fiveMinutesMs,
          state: "degraded",
          availability_permille: 800,
          latency_avg_ms: 30,
        },
        {
          resource_pk: 7,
          bucket_start: timelineStart + 2 * fiveMinutesMs,
          state: "degraded",
          availability_permille: 900,
          latency_avg_ms: null,
        },
      ],
      now: 24 * 60 * 60_000 + halfHourMs / 2,
    });

    expect(projected.availability24hPermille).toBe(900);
    expect(projected.timeline[0]).toEqual({
      bucketStart: timelineStart,
      state: "degraded",
      availabilityPermille: 900,
      latencyMs: 20,
    });
    expect(projected.timeline[1]?.state).toBe("unknown");
  });

  it("projects only explicitly public machine and container fields", () => {
    const projected = projectPublicStatusMachine({
      machine: {
        id: "machine-internal-id",
        public_slug: "b".repeat(32),
        telemetry_pk: 9,
        name: "Edge node",
        description: "Public edge capacity",
        flag_country: "SG",
        flag_position: "after",
        offline_after_seconds: 150,
        maintenance_until: null,
        projection_profile: "detailed",
      },
      latest: {
        machine_pk: 9,
        observed_at: 1_000,
        received_at: 1_000,
        state: "healthy",
        cpu_permille: 250,
        memory_used_bytes: 1_024,
        memory_total_bytes: 4_096,
        storage_used_bytes: 8_192,
        storage_total_bytes: 16_384,
        network_rx_bps: 100,
        network_tx_bps: 50,
        container_inventory_json: null,
      },
      inventory: {
        observedAt: 1_000,
        runtimes: [],
        containers: [
          {
            id: "container-internal-id",
            runtime: "docker",
            runtimeInstance: "default",
            name: "web",
            image: "private.example/internal/web:latest",
            state: "running",
            health: "healthy",
            startedAt: 100,
            restartCount: 0,
            cpuPermille: 20,
            memoryUsedBytes: 256,
            memoryLimitBytes: 512,
            networkRxBps: 10,
            networkTxBps: 5,
            ports: [{ privatePort: 8_080, publicPort: 443, protocol: "tcp" }],
          },
        ],
      },
      publicContainers: [
        {
          id: "container-internal-id",
          machine_id: "machine-internal-id",
          projection_profile: "summary",
        },
      ],
      now: 2_000,
    });

    expect(projected.name).toBe("Edge node");
    expect(projected.flag).toEqual({ country: "SG", position: "after" });
    expect(projected.slug).toBe("b".repeat(32));
    expect(projected.containers).toEqual([
      {
        name: "Container 1",
        state: "running",
        health: "healthy",
        cpuPermille: null,
        memoryUsedBytes: null,
      },
    ]);
    for (const sensitive of [
      "machine-internal-id",
      "container-internal-id",
      "private.example",
      "8080",
      "agent",
    ]) {
      expect(JSON.stringify(projected).toLowerCase()).not.toContain(sensitive.toLowerCase());
    }
  });

  it("enforces service maintenance windows and hides containers when container monitoring is disabled", () => {
    const baseService = {
      id: "service-1",
      telemetry_pk: 7,
      name: "Public API",
      public_slug: "a".repeat(32),
      description: "Customer API",
      projection_profile: "summary" as const,
    };
    expect(
      projectPublicStatusService({
        service: { ...baseService, maintenance_until: 5_000 },
        latest: { service_pk: 7, state: "down", last_transition_at: 100 },
        lastCheckedAt: 200,
        buckets: [],
        now: 2_000,
      }).state,
    ).toBe("maintenance");
    expect(
      projectPublicStatusService({
        service: { ...baseService, maintenance_until: 1_500 },
        latest: { service_pk: 7, state: "maintenance", last_transition_at: 100 },
        lastCheckedAt: 200,
        buckets: [],
        now: 2_000,
      }).state,
    ).toBe("unknown");
    expect(
      projectPublicStatusService({
        service: { ...baseService, maintenance_until: null },
        latest: { service_pk: 7, state: "maintenance", last_transition_at: 100 },
        lastCheckedAt: 200,
        buckets: [],
        now: 2_000,
      }).state,
    ).toBe("unknown");

    const disabledContainers = projectPublicStatusMachine({
      machine: {
        id: "machine-1",
        public_slug: "c".repeat(32),
        telemetry_pk: 9,
        name: "Edge node",
        description: "",
        offline_after_seconds: 150,
        maintenance_until: null,
        flag_country: "ZZ",
        flag_position: "before",
        container_monitoring_enabled: 0,
        projection_profile: "detailed",
      },
      latest: undefined,
      inventory: {
        observedAt: 1_000,
        runtimes: [],
        containers: [
          {
            id: "0123456789abcdef0123456789abcdef",
            runtime: "docker",
            runtimeInstance: "default",
            name: "stale-web",
            image: "example/web:1",
            state: "running",
            health: "healthy",
            startedAt: 100,
            restartCount: 0,
            cpuPermille: 20,
            memoryUsedBytes: 256,
            memoryLimitBytes: 512,
            networkRxBps: 10,
            networkTxBps: 5,
            ports: [],
          },
        ],
      },
      publicContainers: [
        {
          id: "0123456789abcdef0123456789abcdef",
          machine_id: "machine-1",
          projection_profile: "detailed",
        },
      ],
      now: 2_000,
    });
    expect(disabledContainers.flag).toBeNull();
    expect(disabledContainers.containers).toEqual([]);
  });
});
