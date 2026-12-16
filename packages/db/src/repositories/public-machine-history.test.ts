import { Miniflare } from "miniflare";
import { describe, expect, it, vi } from "vitest";
import { readPublicMachineHistory } from "./public-machine-history.js";

describe("published machine history", () => {
  it("reads only closed, measured buckets and allowed columns within the machine and workspace", async () => {
    const mf = new Miniflare({
      compatibilityDate: "2026-07-17",
      d1Databases: { TELEMETRY_DB: "public-history" },
      modules: true,
      script: "export default { fetch() { return new Response('ok'); } }",
    });
    try {
      const db: D1Database = await mf.getD1Database("TELEMETRY_DB");
      const now = Date.UTC(2026, 11, 15);
      const machine = { workspace_pk: 1, telemetry_pk: 5, projection_profile: "detailed" as const };
      for (const [resolution, step] of [
        ["5m", 300_000],
        ["1h", 3_600_000],
      ] as const) {
        const table = "machine_rollups_" + resolution;
        await db
          .prepare(
            `CREATE TABLE ${table} (machine_pk INTEGER, workspace_pk INTEGER, bucket_start INTEGER,
          sample_count INTEGER, cpu_avg_permille INTEGER, cpu_max_permille INTEGER, memory_avg_bytes INTEGER,
          storage_max_bytes INTEGER, network_rx_bytes INTEGER, network_tx_bytes INTEGER, balloon_max_bytes INTEGER)`,
          )
          .run();
        await db
          .prepare(
            `INSERT INTO ${table} VALUES
          (5,1,?,1,400,650,512,2048,128,256,4242),
          (5,1,?,0,1,1,1,1,1,1,1),
          (5,1,?,1,1,1,1,1,1,1,1),
          (5,2,?,1,1,1,1,1,1,1,1),
          (6,1,?,1,1,1,1,1,1,1,1),
          (5,1,?,1,1,1,1,1,1,1,1)`,
          )
          .bind(now - step, now - 2 * step, now, now - 3 * step, now - 4 * step, now - 800 * step)
          .run();
      }
      for (const [range, count] of [
        ["1h", 12],
        ["6h", 72],
        ["24h", 288],
        ["7d", 168],
        ["30d", 720],
        ["constructor", 72],
      ] as const) {
        const history = await readPublicMachineHistory(db, machine, now + 50, range);
        const step = range === "7d" || range === "30d" ? 3_600_000 : 300_000;
        expect(history).toEqual({
          range: range === "constructor" ? "6h" : range,
          count,
          step,
          start: now - count * step,
          points: [
            {
              at: now - step,
              cpuAveragePermille: 400,
              cpuMaxPermille: 650,
              memoryAverageBytes: 512,
              storageMaxBytes: 2048,
              downloadBytes: 128,
              uploadBytes: 256,
            },
          ],
        });
      }
      const prepare = vi.spyOn(db, "prepare");
      expect(
        await readPublicMachineHistory(
          db,
          { ...machine, projection_profile: "summary" },
          now,
          "30d",
        ),
      ).toBeNull();
      expect(prepare).not.toHaveBeenCalled();
      await db.prepare("DROP TABLE machine_rollups_5m").run();
      expect((await readPublicMachineHistory(db, machine, now, null))?.points).toBeNull();
    } finally {
      await mf.dispose();
    }
  });
});
