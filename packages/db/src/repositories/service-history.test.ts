import { Miniflare } from "miniflare";
import { describe, expect, it } from "vitest";

import { encodeHistoryCursor } from "./history-cursor.js";
import {
  decodeStoredCheckHistoryPayload,
  loadServiceHistory,
  ServiceHistoryDataError,
  ServiceHistoryRangeError,
  validateServiceHistoryRange,
} from "./service-history.js";

function payload(value: unknown): ArrayBuffer {
  return new TextEncoder().encode(JSON.stringify(value)).buffer;
}

describe("service history bounds", () => {
  it("accepts the supported raw and rollup windows", () => {
    expect(() => validateServiceHistoryRange("raw", 0, 86_400_000)).not.toThrow();
    expect(() => validateServiceHistoryRange("5m", 0, 7 * 86_400_000)).not.toThrow();
    expect(() => validateServiceHistoryRange("1h", 0, 31 * 86_400_000)).not.toThrow();
  });

  it("rejects unbounded and invalid windows", () => {
    expect(() => validateServiceHistoryRange("raw", 0, 86_400_001)).toThrow(
      ServiceHistoryRangeError,
    );
    expect(() => validateServiceHistoryRange("5m", 2, 1)).toThrow(ServiceHistoryRangeError);
  });
});

describe("stored check history decoder", () => {
  it("decodes Cloudflare v1 and Agent v2 observations", () => {
    expect(
      decodeStoredCheckHistoryPayload(
        payload({
          v: 1,
          observedAt: 1_752_580_800_000,
          state: "healthy",
          latencyMs: 42,
          failureCode: null,
          failureSummary: null,
        }),
      ),
    ).toEqual([
      {
        kind: "raw",
        observedAt: 1_752_580_800_000,
        state: "healthy",
        latencyMs: 42,
        failureCode: null,
        failureSummary: null,
      },
    ]);
    expect(
      decodeStoredCheckHistoryPayload(
        payload({
          v: 2,
          samples: [
            {
              observedAtMs: 1_752_580_810_000,
              state: "down",
              latencyMs: null,
              failureCode: "timeout",
              failureSummary: "Probe timed out",
            },
          ],
        }),
      )[0]?.failureCode,
    ).toBe("timeout");
  });

  it("rejects malformed and unbounded payloads", () => {
    expect(() => decodeStoredCheckHistoryPayload(payload({ v: 2, samples: [] }))).toThrow(
      ServiceHistoryDataError,
    );
    expect(() =>
      decodeStoredCheckHistoryPayload(
        payload({
          v: 2,
          samples: Array.from({ length: 13 }, () => ({ observedAtMs: 1, state: "healthy" })),
        }),
      ),
    ).toThrow(ServiceHistoryDataError);
  });
});

describe("service history hourly cursor tolerance", () => {
  it("accepts hourly cursors floored to the partial starting hour", async () => {
    const miniflare = new Miniflare({
      compatibilityDate: "2026-07-17",
      d1Databases: { CONTROL_DB: "history-control-test", TELEMETRY_DB: "history-telemetry-test" },
      modules: true,
      script: "export default { fetch() { return new Response('ok'); } }",
    });
    try {
      const controlDb = await miniflare.getD1Database("CONTROL_DB");
      const telemetryDb = await miniflare.getD1Database("TELEMETRY_DB");
      await controlDb.batch([
        controlDb.prepare(
          `CREATE TABLE workspaces (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL,
            telemetry_pk INTEGER NOT NULL, deleted_at INTEGER
          )`,
        ),
        controlDb.prepare(
          `CREATE TABLE memberships (
            workspace_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL, status TEXT NOT NULL
          )`,
        ),
        controlDb.prepare(
          `CREATE TABLE services (
            id TEXT PRIMARY KEY, telemetry_pk INTEGER NOT NULL, workspace_id TEXT NOT NULL,
            name TEXT NOT NULL, slug TEXT, description TEXT NOT NULL, maintenance_until INTEGER,
            created_at INTEGER NOT NULL, deleted_at INTEGER
          )`,
        ),
        controlDb.prepare(
          `INSERT INTO workspaces VALUES ('workspace-1', 'Operations', 'operations', 1, NULL)`,
        ),
        controlDb.prepare(
          `INSERT INTO memberships VALUES ('workspace-1', 'admin-1', 'admin', 'active')`,
        ),
        controlDb.prepare(
          `INSERT INTO services VALUES ('service-1', 10, 'workspace-1', 'API', 'api', '', NULL, 1, NULL)`,
        ),
      ]);
      await telemetryDb.batch([
        telemetryDb.prepare(
          `CREATE TABLE status_buckets (
            resource_type INTEGER NOT NULL, resource_pk INTEGER NOT NULL, workspace_pk INTEGER NOT NULL,
            bucket_start INTEGER NOT NULL, bucket_seconds INTEGER NOT NULL, state TEXT NOT NULL,
            availability_permille INTEGER NOT NULL, latency_avg_ms INTEGER, latency_max_ms INTEGER,
            summary_code TEXT NOT NULL
          )`,
        ),
        telemetryDb.prepare(
          `INSERT INTO status_buckets VALUES
            (2, 10, 1, 3300000, 300, 'healthy', 1000, 20, 25, ''),
            (2, 10, 1, 3600000, 300, 'healthy', 1000, 22, 30, '')`,
        ),
      ]);

      const from = 3_300_000;
      const to = 7_200_000;
      const firstHourBucket = 0;
      const page = await loadServiceHistory(
        controlDb,
        telemetryDb,
        "operations",
        "admin-1",
        "service-1",
        "1h",
        from,
        to,
        encodeHistoryCursor("1h", firstHourBucket),
      );
      expect(page.points).toHaveLength(1);
      expect(page.points[0]?.bucketStart).toBe(3_600_000);

      await expect(
        loadServiceHistory(
          controlDb,
          telemetryDb,
          "operations",
          "admin-1",
          "service-1",
          "1h",
          7_200_000,
          14_400_000,
          encodeHistoryCursor("1h", 3_599_999),
        ),
      ).rejects.toThrow(ServiceHistoryRangeError);
    } finally {
      await miniflare.dispose();
    }
  });
});
