import { describe, expect, it } from "vitest";

import {
  buildPublicStatusSnapshot,
  loadCachedPublicStatusView,
  parsePublicStatusSnapshot,
  PUBLIC_STATUS_FRESH_CACHE_TTL_SECONDS,
  PUBLIC_STATUS_SNAPSHOT_TTL_SECONDS,
  publicStatusSnapshotKey,
  publicStatusSnapshotFreshMaxAge,
  readPublicStatusSnapshot,
  writePublicStatusSnapshot,
} from "./public-status-snapshot.js";

const now = 1_752_580_800_000;
const page = {
  workspace: { name: "Operations", slug: "operations", internalId: "private-workspace" },
  dashboard: { name: "System status", token: "private-token" },
  machines: [],
  services: [],
  incidents: [],
  announcements: [],
  updatedAt: now - 1_000,
  overallState: "unknown" as const,
  servicePagination: {
    page: 1,
    pageSize: 25,
    pageCount: 1,
    total: 0,
    from: 0,
    to: 0,
  },
};

describe("public status snapshot", () => {
  it("uses a short freshness window before retaining the snapshot for fallback", () => {
    const boundary = now + PUBLIC_STATUS_FRESH_CACHE_TTL_SECONDS * 1_000;
    expect(publicStatusSnapshotFreshMaxAge(now, now + 500)).toBe(30);
    expect(publicStatusSnapshotFreshMaxAge(now, boundary)).toBe(0);
    expect(publicStatusSnapshotFreshMaxAge(now, boundary + 1)).toBeNull();
    expect(publicStatusSnapshotFreshMaxAge(now + 60_000, now)).toBe(30);
    expect(publicStatusSnapshotFreshMaxAge(now + 60_001, now)).toBeNull();
  });

  it("uses a versioned origin and workspace-scoped cache key", () => {
    expect(publicStatusSnapshotKey("https://status.example.test", "operations", 3).url).toBe(
      "https://status.example.test/__alphaping_cache__/public-status/v3/operations/services/3",
    );
  });

  it("round trips only the explicit public projection", () => {
    const snapshot = buildPublicStatusSnapshot(page, now);
    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain("private-workspace");
    expect(serialized).not.toContain("private-token");
    expect(parsePublicStatusSnapshot(serialized, "operations", now)).toEqual({
      page: {
        workspace: { name: "Operations", slug: "operations" },
        dashboard: { name: "System status" },
        machines: [],
        services: [],
        incidents: [],
        announcements: [],
        updatedAt: now - 1_000,
        overallState: "unknown",
        servicePagination: {
          page: 1,
          pageSize: 25,
          pageCount: 1,
          total: 0,
          from: 0,
          to: 0,
        },
      },
      cachedAt: now,
    });
  });

  it("keeps validated totals across pages and drops invalid status counts", () => {
    const empty = { healthy: 0, degraded: 0, down: 0, offline: 0, unknown: 0, maintenance: 0 };
    const snapshot = buildPublicStatusSnapshot({ ...page, statusCounts: { ...empty } }, now);
    expect(
      parsePublicStatusSnapshot(JSON.stringify(snapshot), "operations", now)?.page.statusCounts,
    ).toEqual(empty);
    const invalid = {
      ...snapshot,
      page: { ...snapshot.page, statusCounts: { ...empty, healthy: 200 } },
    };
    expect(
      parsePublicStatusSnapshot(JSON.stringify(invalid), "operations", now)?.page.statusCounts,
    ).toBeUndefined();
  });

  it("rejects previous versions and reapplies privacy rules to cached fields", () => {
    const snapshot = buildPublicStatusSnapshot(page, now);
    expect(
      parsePublicStatusSnapshot(JSON.stringify({ ...snapshot, version: 2 }), "operations", now),
    ).toBeNull();
    const secret = "192.0.2.21";
    const poisoned = {
      ...snapshot.page,
      workspace: { ...page.workspace, name: secret },
      dashboard: {
        name: secret,
        appearance: { title: secret, description: secret, logoUrl: `https://${secret}/logo.png` },
      },
      machines: [
        {
          slug: "a".repeat(32),
          name: secret,
          description: secret,
          state: "healthy",
          observedAt: now,
          cpuPermille: 300,
          memoryUsedBytes: null,
          memoryTotalBytes: null,
          storageUsedBytes: null,
          storageTotalBytes: null,
          networkRxBps: null,
          networkTxBps: null,
          expectedHost: secret,
          containers: [
            {
              name: secret,
              state: secret,
              health: secret,
              cpuPermille: null,
              memoryUsedBytes: null,
            },
          ],
        },
      ],
      services: [
        {
          slug: "b".repeat(32),
          name: secret,
          description: secret,
          state: "healthy",
          lastCheckedAt: now,
          lastTransitionAt: now,
          availability24hPermille: 1000,
          timeline: [
            {
              bucketStart: now,
              state: "healthy",
              availabilityPermille: 1000,
              latencyMs: 5,
              summaryCode: secret,
            },
          ],
        },
      ],
      servicePagination: { ...page.servicePagination, total: 1, from: 1, to: 1 },
      incidents: [
        {
          id: secret,
          title: secret,
          summary: secret,
          state: "monitoring",
          severity: "minor",
          startsAt: now,
          resolvedAt: null,
          affectedServices: [{ name: secret, impact: "degraded" }],
          updates: [{ id: secret, body: secret, state: secret, publishedAt: now }],
        },
      ],
      announcements: [
        {
          id: secret,
          title: secret,
          body: secret,
          severity: "info",
          startsAt: now,
          expiresAt: now + 100_000,
        },
      ],
    };
    const read = (input: unknown) =>
      parsePublicStatusSnapshot(
        JSON.stringify({ ...snapshot, page: input }),
        "operations",
        now + 60_000,
      );
    const projected = read(poisoned)?.page;
    expect(projected?.machines[0]?.flag).toBeNull();
    const cachedFlag = (flag: unknown) =>
      read({ ...poisoned, machines: [{ ...poisoned.machines[0], flag }] })?.page.machines[0]?.flag;
    expect(cachedFlag({ country: "SG", position: "after", labels: secret })).toEqual({
      country: "SG",
      position: "after",
    });
    expect(cachedFlag({ country: secret, position: "before" })).toBeNull();
    expect(cachedFlag({ country: "SG", position: secret })).toBeNull();
    expect(projected?.machines[0]?.containers[0]).toMatchObject({
      name: "Container 1",
      state: "unknown",
      health: "unknown",
    });
    expect(projected?.services[0]?.timeline[0]).toMatchObject({ latencyMs: 5 });
    expect(projected?.incidents).toHaveLength(1);
    expect(projected?.announcements).toHaveLength(1);
    expect(JSON.stringify(projected)).not.toContain(secret);
    expect(JSON.stringify(projected)).not.toContain("summaryCode");
    expect(
      read({ ...poisoned, services: [{ ...poisoned.services[0], slug: "192-0-2-21" }] }),
    ).toBeNull();
  });

  it("reuses the canonical last page for requests past the end", async () => {
    const origin = "https://status.example.test";
    const entries = new Map<string, Response>();
    const cache = {
      put: async (request: Request, response: Response) => {
        entries.set(request.url, response);
      },
      match: async (request: Request) => entries.get(request.url)?.clone(),
    } as unknown as Cache;
    await writePublicStatusSnapshot(cache, origin, page, now);
    for (const requested of [2, 5, 8]) {
      const snapshot = await readPublicStatusSnapshot(cache, origin, "operations", now, requested);
      expect(snapshot?.page.servicePagination.page).toBe(1);
      expect(snapshot?.cachedAt).toBe(now);
    }
    expect(entries.size).toBe(2);
    expect(await readPublicStatusSnapshot(cache, origin, "other", now, 8)).toBeNull();
    const expired = now + PUBLIC_STATUS_SNAPSHOT_TTL_SECONDS * 1_000 + 1;
    expect(await readPublicStatusSnapshot(cache, origin, "operations", expired, 8)).toBeNull();
  });

  it("round trips validated appearance without arbitrary style or private fields", () => {
    const themed = {
      ...page,
      dashboard: {
        ...page.dashboard,
        appearance: {
          title: "My monitors",
          description: "A public introduction",
          logoUrl: "https://cdn.example.test/logo.svg",
          palette: "mint" as const,
          mode: "dark" as const,
          indexing: "overview" as const,
          density: "compact" as const,
          css: "private-css",
          token: "private-theme-token",
        },
      },
    };
    const snapshot = JSON.stringify(buildPublicStatusSnapshot(themed, now));
    expect(snapshot).not.toContain("private-css");
    expect(snapshot).not.toContain("private-theme-token");
    expect(
      parsePublicStatusSnapshot(snapshot, "operations", now)?.page.dashboard.appearance,
    ).toEqual({
      title: "My monitors",
      description: "A public introduction",
      logoUrl: "https://cdn.example.test/logo.svg",
      palette: "mint",
      mode: "dark",
      indexing: "overview",
      density: "compact",
    });
  });

  it("revalidates logo addresses in cached public projections", () => {
    const snapshot = buildPublicStatusSnapshot(page, now);
    const serialized = JSON.stringify({
      ...snapshot,
      page: {
        ...snapshot.page,
        dashboard: { ...snapshot.page.dashboard, appearance: { logoUrl: "javascript:alert(1)" } },
      },
    });
    expect(
      parsePublicStatusSnapshot(serialized, "operations", now)?.page.dashboard.appearance?.logoUrl,
    ).toBe("");
  });

  it("rejects cross-workspace, future, and expired snapshots", () => {
    const serialized = JSON.stringify(buildPublicStatusSnapshot(page, now));
    expect(parsePublicStatusSnapshot(serialized, "other", now)).toBeNull();
    expect(parsePublicStatusSnapshot(serialized, "operations", now - 60_001)).toBeNull();
    expect(
      parsePublicStatusSnapshot(
        serialized,
        "operations",
        now + PUBLIC_STATUS_SNAPSHOT_TTL_SECONDS * 1_000 + 1,
      ),
    ).toBeNull();
  });

  it("caps the public policy revocation window at five minutes", () => {
    expect(PUBLIC_STATUS_SNAPSHOT_TTL_SECONDS).toBe(5 * 60);
    const serialized = JSON.stringify(buildPublicStatusSnapshot(page, now));
    expect(parsePublicStatusSnapshot(serialized, "operations", now + 5 * 60_000)).not.toBeNull();
    expect(parsePublicStatusSnapshot(serialized, "operations", now + 5 * 60_000 + 1)).toBeNull();
  });

  it("does not extend announcement visibility while serving a stale snapshot", () => {
    const expiringPage = {
      ...page,
      announcements: [
        {
          id: "maintenance-1",
          title: "Scheduled maintenance",
          body: "Maintenance is complete.",
          severity: "maintenance" as const,
          startsAt: now - 60_000,
          expiresAt: now + 1_000,
        },
      ],
    };
    const serialized = JSON.stringify(buildPublicStatusSnapshot(expiringPage, now));

    expect(
      parsePublicStatusSnapshot(serialized, "operations", now)?.page.announcements,
    ).toHaveLength(1);
    expect(
      parsePublicStatusSnapshot(serialized, "operations", now + 1_000)?.page.announcements,
    ).toEqual([]);
  });

  it("stops reading an oversized cache response at the snapshot byte limit", async () => {
    let pulls = 0;
    let canceled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        controller.enqueue(new Uint8Array(64 * 1024));
        if (pulls === 100) controller.close();
      },
      cancel() {
        canceled = true;
      },
    });
    const cache = {
      match: async () => new Response(body),
    } as unknown as Cache;

    await expect(
      readPublicStatusSnapshot(cache, "https://status.example.test", "operations", now),
    ).resolves.toBeNull();
    expect(pulls).toBeLessThan(100);
    expect(canceled).toBe(true);
  });

  it("prefers the newer canonical page when pageCount shrinks below a previously cached page and shares stale fallback for custom domains", async () => {
    const origin = "https://status.example.test";
    const entries = new Map<string, Response>();
    const cache = {
      put: async (request: Request, response: Response) => {
        entries.set(request.url, response);
      },
      match: async (request: Request) => entries.get(request.url)?.clone(),
    } as unknown as Cache;
    const makeService = (index: number) => ({
      name: `Service ${index}`,
      slug: index.toString(16).padStart(32, "0"),
      description: "",
      state: "healthy" as const,
      lastCheckedAt: now,
      lastTransitionAt: now,
      availability24hPermille: 1_000,
      timeline: [],
    });
    const oldPage2 = {
      ...page,
      services: [makeService(26)],
      servicePagination: {
        page: 2,
        pageSize: 25,
        pageCount: 2,
        total: 26,
        from: 26,
        to: 26,
      },
    };
    await writePublicStatusSnapshot(cache, origin, oldPage2, now);

    const shrunkPage1 = {
      ...page,
      services: [makeService(1)],
      servicePagination: {
        page: 1,
        pageSize: 25,
        pageCount: 1,
        total: 1,
        from: 1,
        to: 1,
      },
    };
    await writePublicStatusSnapshot(cache, origin, shrunkPage1, now + 40_000);

    const resolved = await readPublicStatusSnapshot(cache, origin, "operations", now + 45_000, 2);
    expect(resolved?.page.servicePagination).toMatchObject({ page: 1, pageCount: 1, total: 1 });
    expect(resolved?.cachedAt).toBe(now + 40_000);

    const cacheStorage = { open: async () => cache } as unknown as CacheStorage;
    const failingDb = {
      prepare: () => {
        throw new Error("D1 outage");
      },
    } as unknown as D1Database;

    const freshHit = await loadCachedPublicStatusView({
      controlDb: failingDb,
      telemetryDb: failingDb,
      origin,
      workspaceSlug: "operations",
      servicePageParam: "1",
      now: now + 50_000,
      cacheStorage,
      extraHeaders: { "x-alphaping-domain-route": "status" },
    });
    expect(freshHit.headers).toMatchObject({
      "x-alphaping-domain-route": "status",
      "x-alphaping-status-source": "cache",
    });
    expect(freshHit.page.stale).toBe(false);

    const staleFallback = await loadCachedPublicStatusView({
      controlDb: failingDb,
      telemetryDb: failingDb,
      origin,
      workspaceSlug: "operations",
      servicePageParam: "1",
      now: now + 120_000,
      cacheStorage,
      extraHeaders: { "x-alphaping-domain-route": "status" },
    });
    expect(staleFallback.headers).toMatchObject({
      "cache-control": "public, max-age=0, must-revalidate",
      "x-alphaping-domain-route": "status",
      "x-alphaping-status-source": "snapshot",
    });
    expect(staleFallback.page.stale).toBe(true);
  });
});
