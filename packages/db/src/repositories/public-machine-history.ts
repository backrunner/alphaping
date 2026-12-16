import type { PublicMachineRow } from "./public-status-projection.js";

const HOUR = 3_600_000;
const ranges = { "1h": 1, "6h": 6, "24h": 24, "7d": 168, "30d": 720 };
export type PublicHistoryRange = keyof typeof ranges;

export interface PublicHistoryPoint {
  at: number;
  cpuAveragePermille: number;
  cpuMaxPermille: number;
  memoryAverageBytes: number;
  storageMaxBytes: number;
  downloadBytes: number;
  uploadBytes: number;
}

export interface PublicMachineHistory {
  range: PublicHistoryRange;
  start: number;
  step: number;
  count: number;
  points: readonly PublicHistoryPoint[] | null;
}

// Only called with the result of the public dashboard + resource policy join.
// Keep this internal, separate from authenticated raw history and diagnostics.
export async function readPublicMachineHistory(
  db: D1Database,
  machine: Pick<PublicMachineRow, "projection_profile" | "telemetry_pk"> & { workspace_pk: number },
  now: number,
  requestedRange: string | null,
): Promise<PublicMachineHistory | null> {
  if (machine.projection_profile !== "detailed") return null;
  const range =
    requestedRange && Object.hasOwn(ranges, requestedRange)
      ? (requestedRange as PublicHistoryRange)
      : "6h";
  const hourly = ranges[range] > 24;
  const table = hourly ? "machine_rollups_1h" : "machine_rollups_5m";
  const step = hourly ? HOUR : 300_000;
  const count = (ranges[range] * HOUR) / step;
  const end = Math.floor(now / step) * step;
  const start = end - count * step;
  const window = { range, step, count, start };
  try {
    const rows = await db
      .prepare(
        `SELECT bucket_start AS at, cpu_avg_permille AS cpuAveragePermille,
              cpu_max_permille AS cpuMaxPermille, memory_avg_bytes AS memoryAverageBytes,
              storage_max_bytes AS storageMaxBytes, network_rx_bytes AS downloadBytes,
              network_tx_bytes AS uploadBytes
         FROM ${table}
        WHERE workspace_pk = ? AND machine_pk = ? AND bucket_start >= ? AND bucket_start < ?
          AND sample_count > 0
        ORDER BY bucket_start LIMIT ?`,
      )
      .bind(machine.workspace_pk, machine.telemetry_pk, start, end, count)
      .all<PublicHistoryPoint>();
    return { ...window, points: rows.results };
  } catch {
    // Preserve the current public status during a rollup read failure.
    return { ...window, points: null };
  }
}
