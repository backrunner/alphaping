import {
  normalizeSiteAppearance,
  readMachineFlag,
  publicStatusAppearance,
  publicStatusText,
  isPublicWorkspaceSlug,
  isPublicResourceSlug,
  publicContainerHealth,
  publicContainerState,
  publicIncidentState,
} from "@alphaping/contracts";
import {
  loadPublicStatusPage,
  PublicStatusDataError,
  PublicStatusNotFoundError,
  type PublicStatusPage,
} from "@alphaping/db";
import { error } from "@sveltejs/kit";

import {
  normalizePublicStatusServicePage,
  PUBLIC_STATUS_MAX_SERVICE_PAGES,
  PUBLIC_STATUS_SERVICE_PAGE_SIZE,
  type PublicStatusView,
} from "#lib/public-status-view.ts";

export const PUBLIC_STATUS_SNAPSHOT_TTL_SECONDS = 5 * 60;
export const PUBLIC_STATUS_FRESH_CACHE_TTL_SECONDS = 30;
export const PUBLIC_STATUS_SNAPSHOT_CACHE = "alphaping-public-status-v3";

const MAX_SNAPSHOT_BYTES = 1024 * 1024;
const serviceStates = new Set(["healthy", "degraded", "down", "maintenance", "unknown"]);
const machineStates = new Set(["healthy", "degraded", "down", "offline", "maintenance", "unknown"]);

interface PublicStatusSnapshot {
  version: 3;
  cachedAt: number;
  page: PublicStatusView;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function boundedString(value: unknown, maximum: number, allowEmpty = true): string | null {
  return typeof value === "string" && value.length <= maximum && (allowEmpty || value.length > 0)
    ? value
    : null;
}

function integer(value: unknown, minimum = 0, maximum = Number.MAX_SAFE_INTEGER): number | null {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= minimum &&
    value <= maximum
    ? value
    : null;
}

function nullableInteger(
  value: unknown,
  minimum = 0,
  maximum = Number.MAX_SAFE_INTEGER,
): number | null | undefined {
  return value === null ? null : (integer(value, minimum, maximum) ?? undefined);
}

function boundedArray<T>(
  value: unknown,
  maximum: number,
  sanitize: (item: unknown, index: number) => T | null,
): readonly T[] | null {
  if (!Array.isArray(value) || value.length > maximum) return null;
  const result: T[] = [];
  for (const item of value) {
    const sanitized = sanitize(item, result.length);
    if (sanitized === null) return null;
    result.push(sanitized);
  }
  return result;
}

function sanitizeMachine(value: unknown): PublicStatusPage["machines"][number] | null {
  if (!isRecord(value)) return null;
  const slug = boundedString(value.slug, 200, false);
  const name = boundedString(value.name, 200, false);
  const description = boundedString(value.description, 2_000);
  const observedAt = nullableInteger(value.observedAt);
  const cpuPermille = nullableInteger(value.cpuPermille, 0, 1_000);
  const memoryUsedBytes = nullableInteger(value.memoryUsedBytes);
  const memoryTotalBytes = nullableInteger(value.memoryTotalBytes);
  const storageUsedBytes = nullableInteger(value.storageUsedBytes);
  const storageTotalBytes = nullableInteger(value.storageTotalBytes);
  const networkRxBps = nullableInteger(value.networkRxBps);
  const networkTxBps = nullableInteger(value.networkTxBps);
  const containers = boundedArray(value.containers, 500, (item, index) => {
    if (!isRecord(item)) return null;
    const containerName = boundedString(item.name, 200, false);
    const state = boundedString(item.state, 64, false);
    const health = boundedString(item.health, 64, false);
    const containerCpu = nullableInteger(item.cpuPermille, 0, 1_000);
    const containerMemory = nullableInteger(item.memoryUsedBytes);
    if (
      containerName === null ||
      state === null ||
      health === null ||
      containerCpu === undefined ||
      containerMemory === undefined
    ) {
      return null;
    }
    return {
      name: `Container ${index + 1}`,
      state: publicContainerState(state),
      health: publicContainerHealth(health),
      cpuPermille: containerCpu,
      memoryUsedBytes: containerMemory,
    };
  });
  if (
    slug === null ||
    !isPublicResourceSlug(slug) ||
    name === null ||
    description === null ||
    typeof value.state !== "string" ||
    !machineStates.has(value.state) ||
    observedAt === undefined ||
    cpuPermille === undefined ||
    memoryUsedBytes === undefined ||
    memoryTotalBytes === undefined ||
    storageUsedBytes === undefined ||
    storageTotalBytes === undefined ||
    networkRxBps === undefined ||
    networkTxBps === undefined ||
    containers === null
  ) {
    return null;
  }
  return {
    slug,
    name: publicStatusText(name, "Machine"),
    flag: isRecord(value.flag) ? readMachineFlag(value.flag.country, value.flag.position) : null,
    description: publicStatusText(description),
    state: value.state as PublicStatusPage["machines"][number]["state"],
    observedAt,
    cpuPermille,
    memoryUsedBytes,
    memoryTotalBytes,
    storageUsedBytes,
    storageTotalBytes,
    networkRxBps,
    networkTxBps,
    containers,
  };
}

function sanitizeService(value: unknown): PublicStatusPage["services"][number] | null {
  if (!isRecord(value)) return null;
  const name = boundedString(value.name, 200, false);
  const slug = boundedString(value.slug, 200, false);
  const description = boundedString(value.description, 2_000);
  const lastCheckedAt = nullableInteger(value.lastCheckedAt);
  const lastTransitionAt = nullableInteger(value.lastTransitionAt);
  const availability = nullableInteger(value.availability24hPermille, 0, 1_000);
  const timeline = boundedArray(value.timeline, 48, (item) => {
    if (!isRecord(item)) return null;
    const bucketStart = integer(item.bucketStart);
    const bucketAvailability = nullableInteger(item.availabilityPermille, 0, 1_000);
    const latencyMs = nullableInteger(item.latencyMs, 0, 120_000);
    if (
      bucketStart === null ||
      typeof item.state !== "string" ||
      !serviceStates.has(item.state) ||
      bucketAvailability === undefined ||
      latencyMs === undefined
    ) {
      return null;
    }
    return {
      bucketStart,
      state: item.state as PublicStatusPage["services"][number]["timeline"][number]["state"],
      availabilityPermille: bucketAvailability,
      latencyMs,
    };
  });
  if (
    name === null ||
    slug === null ||
    !isPublicResourceSlug(slug) ||
    description === null ||
    typeof value.state !== "string" ||
    !serviceStates.has(value.state) ||
    lastCheckedAt === undefined ||
    lastTransitionAt === undefined ||
    availability === undefined ||
    timeline === null
  ) {
    return null;
  }
  return {
    name: publicStatusText(name, "Service"),
    slug,
    description: publicStatusText(description),
    state: value.state as PublicStatusPage["services"][number]["state"],
    lastCheckedAt,
    lastTransitionAt,
    availability24hPermille: availability,
    timeline,
  };
}

function sanitizeIncident(
  value: unknown,
  index: number,
): PublicStatusPage["incidents"][number] | null {
  if (!isRecord(value)) return null;
  const id = boundedString(value.id, 128, false);
  const title = boundedString(value.title, 300, false);
  const summary = boundedString(value.summary, 4_000);
  const startsAt = integer(value.startsAt);
  const resolvedAt = nullableInteger(value.resolvedAt);
  const affectedServices = boundedArray(value.affectedServices, 200, (item) => {
    if (!isRecord(item)) return null;
    const name = boundedString(item.name, 200, false);
    const impact = item.impact;
    if (name === null || (impact !== "degraded" && impact !== "down")) return null;
    return { name: publicStatusText(name, "Service"), impact } as const;
  });
  const updates = boundedArray(value.updates, 20, (item, updateIndex) => {
    if (!isRecord(item)) return null;
    const updateId = boundedString(item.id, 128, false);
    const state = boundedString(item.state, 64, false);
    const body = boundedString(item.body, 8_000);
    const publishedAt = integer(item.publishedAt);
    if (updateId === null || state === null || body === null || publishedAt === null) return null;
    return {
      id: String(updateIndex),
      state: publicIncidentState(state),
      body: publicStatusText(body),
      publishedAt,
    };
  });
  if (
    id === null ||
    title === null ||
    summary === null ||
    (value.severity !== "minor" && value.severity !== "major" && value.severity !== "critical") ||
    (value.state !== "investigating" &&
      value.state !== "identified" &&
      value.state !== "monitoring" &&
      value.state !== "resolved") ||
    startsAt === null ||
    resolvedAt === undefined ||
    affectedServices === null ||
    updates === null
  ) {
    return null;
  }
  return {
    id: String(index),
    title: publicStatusText(title, "Service incident"),
    summary: publicStatusText(summary),
    severity: value.severity,
    state: value.state,
    startsAt,
    resolvedAt,
    affectedServices,
    updates,
  };
}

function sanitizeAnnouncement(
  value: unknown,
  index: number,
): PublicStatusPage["announcements"][number] | null {
  if (!isRecord(value)) return null;
  const id = boundedString(value.id, 128, false);
  const title = boundedString(value.title, 300, false);
  const body = boundedString(value.body, 8_000);
  const startsAt = integer(value.startsAt);
  const expiresAt = integer(value.expiresAt);
  if (
    id === null ||
    title === null ||
    body === null ||
    (value.severity !== "info" &&
      value.severity !== "maintenance" &&
      value.severity !== "minor" &&
      value.severity !== "major" &&
      value.severity !== "critical") ||
    startsAt === null ||
    expiresAt === null
  ) {
    return null;
  }
  return {
    id: String(index),
    title: publicStatusText(title, "Announcement"),
    body: publicStatusText(body),
    severity: value.severity,
    startsAt,
    expiresAt,
  };
}

function sanitizePage(value: unknown, workspaceSlug: string): PublicStatusPage | null {
  if (!isRecord(value) || !isRecord(value.workspace) || !isRecord(value.dashboard)) return null;
  const workspaceName = boundedString(value.workspace.name, 200, false);
  const slug = boundedString(value.workspace.slug, 200, false);
  const dashboardName = boundedString(value.dashboard.name, 200, false);
  const machines = boundedArray(value.machines, 200, sanitizeMachine);
  const services = boundedArray(value.services, 200, sanitizeService);
  const incidents = boundedArray(value.incidents, 20, sanitizeIncident);
  const announcements = boundedArray(value.announcements, 20, sanitizeAnnouncement);
  const updatedAt = nullableInteger(value.updatedAt);
  if (
    workspaceName === null ||
    slug === null ||
    slug !== workspaceSlug ||
    !isPublicWorkspaceSlug(slug) ||
    dashboardName === null ||
    machines === null ||
    services === null ||
    incidents === null ||
    announcements === null ||
    updatedAt === undefined
  ) {
    return null;
  }
  return {
    workspace: { name: publicStatusText(workspaceName, "Status"), slug },
    dashboard: {
      name: publicStatusText(dashboardName, "Status"),
      ...(value.dashboard.appearance === undefined
        ? {}
        : {
            appearance: publicStatusAppearance(normalizeSiteAppearance(value.dashboard.appearance)),
          }),
    },
    machines,
    services,
    incidents,
    announcements,
    updatedAt,
  };
}

function sanitizeCounts(value: unknown, total: number): PublicStatusView["statusCounts"] {
  if (!isRecord(value)) return;
  const counts = { healthy: 0, degraded: 0, down: 0, offline: 0, maintenance: 0, unknown: 0 };
  for (const key of Object.keys(counts) as (keyof typeof counts)[]) {
    const count = integer(value[key], 0, total);
    if (count === null) return;
    counts[key] = count;
  }
  return Object.values(counts).reduce((sum, count) => sum + count, 0) === total
    ? counts
    : undefined;
}

function sanitizeView(value: unknown, workspaceSlug: string): PublicStatusView | null {
  if (!isRecord(value) || !isRecord(value.servicePagination)) return null;
  const page = sanitizePage(value, workspaceSlug);
  const pagination = value.servicePagination;
  const currentPage = integer(pagination.page, 1, PUBLIC_STATUS_MAX_SERVICE_PAGES);
  const pageSize = integer(pagination.pageSize, PUBLIC_STATUS_SERVICE_PAGE_SIZE);
  const pageCount = integer(pagination.pageCount, 1, PUBLIC_STATUS_MAX_SERVICE_PAGES);
  const total = integer(pagination.total, 0, 200);
  const from = integer(pagination.from, 0, 200);
  const to = integer(pagination.to, 0, 200);
  if (
    !page ||
    typeof value.overallState !== "string" ||
    !serviceStates.has(value.overallState) ||
    currentPage === null ||
    pageSize !== PUBLIC_STATUS_SERVICE_PAGE_SIZE ||
    pageCount === null ||
    total === null ||
    from === null ||
    to === null ||
    pageCount !== Math.max(1, Math.ceil(total / pageSize)) ||
    currentPage > pageCount
  ) {
    return null;
  }
  const expectedFrom = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const expectedTo = Math.min(currentPage * pageSize, total);
  if (
    from !== expectedFrom ||
    to !== expectedTo ||
    page.services.length !== (total === 0 ? 0 : to - from + 1)
  ) {
    return null;
  }
  const statusCounts = sanitizeCounts(value.statusCounts, total + page.machines.length);
  return {
    ...page,
    ...(statusCounts ? { statusCounts } : {}),
    overallState: value.overallState as PublicStatusView["overallState"],
    servicePagination: { page: currentPage, pageSize, pageCount, total, from, to },
  };
}

function visibleAnnouncements(
  page: PublicStatusView,
  now: number,
): PublicStatusView["announcements"] {
  return page.announcements.filter(
    (announcement) => announcement.startsAt <= now && announcement.expiresAt > now,
  );
}

export function publicStatusSnapshotKey(
  origin: string,
  workspaceSlug: string,
  servicePage = 1,
): Request {
  const normalizedPage = normalizePublicStatusServicePage(String(servicePage));
  const url = new URL(
    `/__alphaping_cache__/public-status/v3/${encodeURIComponent(workspaceSlug)}/services/${normalizedPage}`,
    origin,
  );
  return new Request(url, { method: "GET" });
}

export function buildPublicStatusSnapshot(
  page: PublicStatusView,
  cachedAt: number,
): PublicStatusSnapshot {
  const sanitized = sanitizeView(page, page.workspace.slug);
  if (!sanitized || integer(cachedAt) === null) throw new Error("invalid_public_status_snapshot");
  return { version: 3, cachedAt, page: sanitized };
}

export function parsePublicStatusSnapshot(
  value: string,
  workspaceSlug: string,
  now: number,
): { page: PublicStatusView; cachedAt: number } | null {
  if (value.length === 0 || value.length > MAX_SNAPSHOT_BYTES) return null;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!isRecord(parsed) || parsed.version !== 3) return null;
    const cachedAt = integer(parsed.cachedAt);
    if (
      cachedAt === null ||
      cachedAt > now + 60_000 ||
      now - cachedAt > PUBLIC_STATUS_SNAPSHOT_TTL_SECONDS * 1_000
    ) {
      return null;
    }
    const page = sanitizeView(parsed.page, workspaceSlug);
    return page
      ? {
          page: { ...page, announcements: visibleAnnouncements(page, now) },
          cachedAt,
        }
      : null;
  } catch {
    return null;
  }
}

const CLOCK_SKEW_TOLERANCE_MS = 60_000;

export function publicStatusSnapshotFreshMaxAge(cachedAt: number, now: number): number | null {
  if (
    !Number.isSafeInteger(cachedAt) ||
    !Number.isSafeInteger(now) ||
    cachedAt < 0 ||
    now < 0 ||
    cachedAt > now + CLOCK_SKEW_TOLERANCE_MS
  ) {
    return null;
  }
  const elapsedMs = Math.max(0, now - cachedAt);
  const remainingMs = PUBLIC_STATUS_FRESH_CACHE_TTL_SECONDS * 1_000 - elapsedMs;
  return remainingMs < 0 ? null : Math.ceil(remainingMs / 1_000);
}

async function readBoundedSnapshotText(response: Response): Promise<string> {
  const declaredLength = response.headers.get("content-length");
  if (
    declaredLength !== null &&
    /^\d+$/.test(declaredLength) &&
    Number(declaredLength) > MAX_SNAPSHOT_BYTES
  ) {
    throw new Error("public_status_snapshot_too_large");
  }
  if (response.body === null) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_SNAPSHOT_BYTES) {
        throw new Error("public_status_snapshot_too_large");
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export async function writePublicStatusSnapshot(
  cache: Cache,
  origin: string,
  page: PublicStatusView,
  cachedAt: number,
): Promise<void> {
  const snapshot = buildPublicStatusSnapshot(page, cachedAt);
  const serialized = JSON.stringify(snapshot);
  if (new TextEncoder().encode(serialized).byteLength > MAX_SNAPSHOT_BYTES) {
    throw new Error("public_status_snapshot_too_large");
  }
  const cacheControl = `public, max-age=${PUBLIC_STATUS_SNAPSHOT_TTL_SECONDS}`;
  await Promise.all([
    cache.put(
      publicStatusSnapshotKey(origin, page.workspace.slug, page.servicePagination.page),
      new Response(serialized, {
        headers: {
          "cache-control": cacheControl,
          "content-type": "application/json",
          "x-alphaping-cached-at": String(cachedAt),
        },
      }),
    ),
    cache.put(
      publicStatusPageCountKey(origin, page.workspace.slug),
      new Response(null, {
        headers: {
          "cache-control": cacheControl,
          "x-alphaping-page-count": String(page.servicePagination.pageCount),
          "x-alphaping-cached-at": String(cachedAt),
        },
      }),
    ),
  ]);
}

function publicStatusPageCountKey(origin: string, workspaceSlug: string): Request {
  return new Request(
    new URL(
      `/__alphaping_cache__/public-status/v3/${encodeURIComponent(workspaceSlug)}/service-page-count`,
      origin,
    ),
  );
}

export async function readPublicStatusSnapshot(
  cache: Cache,
  origin: string,
  workspaceSlug: string,
  now: number,
  servicePage = 1,
  freshOnly = false,
): Promise<{ page: PublicStatusView; cachedAt: number } | null> {
  try {
    const readPage = async (requested: number) => {
      const response = await cache.match(publicStatusSnapshotKey(origin, workspaceSlug, requested));
      // Skip deserializing a large expired projection on routine refresh. This header
      // can only prevent a hit. The body still has to pass the full privacy/TTL checks.
      const hint = response?.headers.get("x-alphaping-cached-at");
      if (freshOnly && hint && publicStatusSnapshotFreshMaxAge(Number(hint), now) === null) {
        // A cloned response's cancellation can wait on an independent reader.
        void response?.body?.cancel().catch(() => undefined);
        return null;
      }
      return response
        ? parsePublicStatusSnapshot(await readBoundedSnapshotText(response), workspaceSlug, now)
        : null;
    };
    if (servicePage <= 1) return await readPage(1);
    const [direct, hint] = await Promise.all([
      readPage(servicePage),
      cache.match(publicStatusPageCountKey(origin, workspaceSlug)),
    ]);
    const pageCount = integer(
      Number(hint?.headers.get("x-alphaping-page-count")),
      1,
      PUBLIC_STATUS_MAX_SERVICE_PAGES,
    );
    const hintAt = integer(Number(hint?.headers.get("x-alphaping-cached-at")), 0);
    const validHint =
      pageCount !== null &&
      hintAt !== null &&
      hintAt <= now + CLOCK_SKEW_TOLERANCE_MS &&
      now - hintAt <= PUBLIC_STATUS_SNAPSHOT_TTL_SECONDS * 1_000;
    if (validHint && (direct === null || hintAt >= direct.cachedAt) && pageCount < servicePage) {
      const canonical = await readPage(pageCount);
      return canonical?.page.servicePagination.pageCount === pageCount
        ? { ...canonical, cachedAt: Math.min(canonical.cachedAt, hintAt) }
        : null;
    }
    return direct;
  } catch {
    return null;
  }
}

export interface LoadedPublicStatusView {
  page: PublicStatusView & { stale: boolean; snapshotAt: number };
  headers: Record<string, string>;
}

export async function loadCachedPublicStatusView(input: {
  controlDb: D1Database;
  telemetryDb: D1Database;
  origin: string;
  workspaceSlug: string;
  servicePageParam: string | null;
  now?: number;
  cacheStorage?: CacheStorage;
  extraHeaders?: Readonly<Record<string, string>>;
}): Promise<LoadedPublicStatusView> {
  if (!isPublicWorkspaceSlug(input.workspaceSlug)) throw error(404, "Status page not found");
  const now = input.now ?? Date.now();
  const servicePage = normalizePublicStatusServicePage(input.servicePageParam);
  const storage = input.cacheStorage ?? (typeof caches === "undefined" ? undefined : caches);
  const cache = storage ? await storage.open(PUBLIC_STATUS_SNAPSHOT_CACHE).catch(() => null) : null;
  const snapshot = cache
    ? await readPublicStatusSnapshot(
        cache,
        input.origin,
        input.workspaceSlug,
        now,
        servicePage,
        true,
      ).catch(() => null)
    : null;
  const freshCacheMaxAge = snapshot
    ? publicStatusSnapshotFreshMaxAge(snapshot.cachedAt, now)
    : null;
  if (snapshot && freshCacheMaxAge !== null) {
    return {
      page: { ...snapshot.page, stale: false, snapshotAt: snapshot.cachedAt },
      headers: {
        ...input.extraHeaders,
        "cache-control": `public, max-age=${freshCacheMaxAge}, must-revalidate`,
        "x-alphaping-status-source": "cache",
      },
    };
  }
  try {
    const page = await loadPublicStatusPage(
      input.controlDb,
      input.telemetryDb,
      input.workspaceSlug,
      now,
      { servicePage, servicePageSize: PUBLIC_STATUS_SERVICE_PAGE_SIZE },
    );
    if (cache) {
      await writePublicStatusSnapshot(cache, input.origin, page, now).catch(() => undefined);
    }
    return {
      page: { ...page, stale: false, snapshotAt: now },
      headers: {
        ...input.extraHeaders,
        "cache-control": "public, max-age=30, must-revalidate",
        "x-alphaping-status-source": "live",
      },
    };
  } catch (cause) {
    if (cause instanceof PublicStatusNotFoundError) throw error(404, "Status page not found");
    const fallback =
      snapshot ??
      (cache
        ? await readPublicStatusSnapshot(cache, input.origin, input.workspaceSlug, now, servicePage)
        : null);
    if (fallback) {
      return {
        page: { ...fallback.page, stale: true, snapshotAt: fallback.cachedAt },
        headers: {
          ...input.extraHeaders,
          "cache-control": "public, max-age=0, must-revalidate",
          "x-alphaping-status-source": "snapshot",
        },
      };
    }
    if (cause instanceof PublicStatusDataError) {
      throw error(503, "Status data exceeds the supported limit");
    }
    throw cause;
  }
}
