import type { MachineHistoryPoint } from "@alphaping/db";

export const HISTORY_COLUMNS = 120;

export type ChartPoint = Pick<
  MachineHistoryPoint,
  | "bucketStart"
  | "cpuAveragePermille"
  | "memoryAverageBytes"
  | "storageMaxBytes"
  | "networkRxBps"
  | "networkTxBps"
  | "networkRxBytes"
  | "networkTxBytes"
  | "cpuStealPermille"
  | "balloonBytes"
>;

function averageNullable(values: readonly (number | null)[]): number | null {
  const present = values.filter((value): value is number => value !== null);
  return present.length === 0
    ? null
    : Math.round(present.reduce((total, value) => total + value, 0) / present.length);
}

// Use the requested time window, so a missing interval leaves a gap in every chart.
export function compactPoints(source: readonly MachineHistoryPoint[], from: number, to: number) {
  const groups = new Map<number, MachineHistoryPoint[]>();
  for (const point of source) {
    if (point.bucketStart < from || point.bucketStart >= to) continue;
    const column = 1 + Math.floor(((point.bucketStart - from) * HISTORY_COLUMNS) / (to - from));
    const group = groups.get(column);
    if (group) group.push(point);
    else groups.set(column, [point]);
  }
  const compacted: (ChartPoint & { column: number })[] = [];
  for (const [column, group] of groups) {
    const first = group[0];
    if (!first) continue;
    const sampleCount = group.reduce((total, point) => total + point.sampleCount, 0);
    const divisor = Math.max(1, sampleCount);
    const validSteal = group.reduce((total, point) => total + point.cpuStealSampleCount, 0);
    const stealTotal = group.reduce(
      (total, point) => total + (point.cpuStealPermille ?? 0) * point.cpuStealSampleCount,
      0,
    );
    const balloons = group.flatMap((point) =>
      point.balloonBytes === null ? [] : [point.balloonBytes],
    );
    compacted.push({
      column,
      bucketStart: first.bucketStart,
      cpuStealPermille: validSteal ? Math.round(stealTotal / validSteal) : null,
      balloonBytes: balloons.length ? Math.max(...balloons) : null,
      cpuAveragePermille: Math.round(
        group.reduce((total, point) => total + point.cpuAveragePermille * point.sampleCount, 0) /
          divisor,
      ),
      memoryAverageBytes: Math.round(
        group.reduce((total, point) => total + point.memoryAverageBytes * point.sampleCount, 0) /
          divisor,
      ),
      storageMaxBytes: Math.max(...group.map((point) => point.storageMaxBytes)),
      networkRxBytes: group.reduce((total, point) => total + point.networkRxBytes, 0),
      networkTxBytes: group.reduce((total, point) => total + point.networkTxBytes, 0),
      networkRxBps: averageNullable(group.map((point) => point.networkRxBps)),
      networkTxBps: averageNullable(group.map((point) => point.networkTxBps)),
    });
  }
  return compacted;
}
