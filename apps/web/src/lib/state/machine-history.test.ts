import { parseHostPressure } from "@alphaping/contracts";
import type { MachineHistoryPoint } from "@alphaping/db";
import { describe, expect, it } from "vitest";
import { compactPoints, HISTORY_COLUMNS } from "./machine-history.js";

function point(
  bucketStart: number,
  steal: number | null,
  count: number,
  balloonBytes: number | null,
): MachineHistoryPoint {
  return {
    ...parseHostPressure({ cpuStealPermille: steal, balloonBytes }),
    bucketStart,
    cpuStealSampleCount: count,
    sampleCount: 5,
    cpuAveragePermille: 0,
    cpuMaxPermille: 0,
    memoryAverageBytes: 0,
    memoryTotalBytes: null,
    storageMaxBytes: 0,
    storageTotalBytes: null,
    networkRxBytes: 0,
    networkTxBytes: 0,
    networkRxBps: null,
    networkTxBps: null,
    load1mMilli: null,
    uptimeSeconds: null,
  };
}

describe("host pressure history", () => {
  it("leaves time gaps and weights only measured samples, including real zeroes", () => {
    const end = HISTORY_COLUMNS * 10;
    expect(
      compactPoints(
        [
          point(0, null, 0, null),
          point(1, 100, 1, 2048),
          point(2, 0, 4, 0),
          point(end - 1, null, 0, null),
          point(end, 500, 1, 4096),
        ],
        0,
        end,
      ),
    ).toMatchObject([
      { column: 1, cpuStealPermille: 20, balloonBytes: 2048 },
      { column: HISTORY_COLUMNS, cpuStealPermille: null, balloonBytes: null },
    ]);
  });
});
