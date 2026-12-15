import { trafficPeriod } from "@alphaping/contracts";
import { loadMachineBillingScope, MachineNotFoundError } from "./machines.js";

const hour = 3_600_000;
const fiveMinutes = 300_000;

export interface MachineTraffic {
  revision: number;
  start: number;
  end: number;
  through: number | null;
  partial: boolean;
  uploaded: number;
  downloaded: number;
}

export async function loadMachineTraffic(
  controlDb: D1Database,
  telemetryDb: D1Database,
  workspaceSlug: string,
  userId: string,
  machineId: string,
  now = Date.now(),
): Promise<MachineTraffic> {
  const { machinePk, workspacePk, billing, revision } = await loadMachineBillingScope(
    controlDb,
    workspaceSlug,
    userId,
    machineId,
  );
  if (!billing?.trafficLimit) throw new MachineNotFoundError();
  const { start, end } = trafficPeriod(billing, now);
  const closedHour = Math.floor(now / hour) * hour;
  const closedFive = Math.floor(now / fiveMinutes) * fiveMinutes;

  // A missed closing report can leave only 5m rows. Recover recent gaps and
  // the current hour without counting any complete hour twice.
  const totals = await telemetryDb
    .prepare(
      `SELECT total(network_rx_bytes) AS downloaded, total(network_tx_bytes) AS uploaded,
            max(bucket_start + duration) AS through, total(duration) AS covered
       FROM (
         SELECT bucket_start, network_rx_bytes, network_tx_bytes, 3600000 AS duration
           FROM machine_rollups_1h
          WHERE machine_pk = ?1 AND workspace_pk = ?2
            AND bucket_start >= ?3 AND bucket_start < ?4 AND sample_count > 0
         UNION ALL
         SELECT f.bucket_start, f.network_rx_bytes, f.network_tx_bytes, 300000 AS duration
           FROM machine_rollups_5m f
          WHERE f.machine_pk = ?1 AND f.workspace_pk = ?2
            AND f.bucket_start >= ?5 AND f.bucket_start < ?6 AND f.sample_count > 0
            AND (f.bucket_start >= ?4 OR NOT EXISTS (
              SELECT 1 FROM machine_rollups_1h h
               WHERE h.machine_pk = ?1 AND h.workspace_pk = ?2
                 AND h.bucket_start = f.bucket_start - (f.bucket_start % 3600000)
                 AND h.sample_count > 0
            ))
       )`,
    )
    .bind(
      machinePk,
      workspacePk,
      start,
      closedHour,
      Math.max(start, closedHour - 24 * hour),
      closedFive,
    )
    .first<{ uploaded: number; downloaded: number; through: number | null; covered: number }>();
  if (!totals) throw new Error("Traffic summary unavailable");
  return {
    start,
    end,
    revision,
    through: totals.through,
    partial: totals.covered < closedFive - start,
    uploaded: totals.uploaded,
    downloaded: totals.downloaded,
  };
}
