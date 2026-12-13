export function estimateTelemetryStorageGb(input: {
  machineCount: number;
  checkCount: number;
  retention: { rawDays: number; rollup5mDays: number; rollup1hDays: number };
}): number {
  const rawBytesPerDay = input.machineCount * 1_440 * 2_048 + input.checkCount * 1_440 * 512;
  const rollup5mBytesPerDay = (input.machineCount + input.checkCount) * 288 * 320;
  const rollup1hBytesPerDay = (input.machineCount + input.checkCount) * 24 * 320;
  return (
    (rawBytesPerDay * input.retention.rawDays +
      rollup5mBytesPerDay * input.retention.rollup5mDays +
      rollup1hBytesPerDay * input.retention.rollup1hDays) /
    1_000_000_000
  );
}
