import type { PublicHistoryPoint, PublicMachineHistory } from "@alphaping/db";
import { formatBytes, formatPercent } from "#lib/utils/format.ts";

export type Reading = number | null;
export type ChartUnit = "bytes" | "permille" | "milliseconds";
export interface ChartSeries {
  label: string;
  values: readonly Reading[];
  peak?: number | undefined;
}
export interface ChartWindow {
  start: number;
  step: number;
  count: number;
}

export function machineSeries(history: PublicMachineHistory) {
  const samples = new Map(history.points?.map((point) => [point.at, point]));
  const timeline = Array.from({ length: history.count }, (_, i) =>
    samples.get(history.start + history.step * i),
  );
  const extract = (key: keyof PublicHistoryPoint) =>
    timeline.map((sample) => sample?.[key] ?? null);
  return {
    cpu: [
      {
        label: "CPU",
        values: extract("cpuAveragePermille"),
        peak: statistics(extract("cpuMaxPermille"))?.peak,
      },
    ],
    memory: [{ label: "Memory", values: extract("memoryAverageBytes") }],
    storage: [{ label: "Storage", values: extract("storageMaxBytes") }],
    network: [
      { label: "Download", values: extract("downloadBytes") },
      { label: "Upload", values: extract("uploadBytes") },
    ],
  };
}

export function statistics(values: readonly Reading[]) {
  const measured = values.filter((n): n is number => n !== null && Number.isFinite(n));
  if (!measured.length) return null;
  const total = measured.reduce((sum, value) => sum + value, 0);
  return {
    total,
    count: measured.length,
    average: total / measured.length,
    peak: Math.max(...measured),
  };
}

export function chartValue(value: Reading | undefined, unit: ChartUnit) {
  if (value == null) return "—";
  if (unit === "permille") return formatPercent(value);
  if (unit === "milliseconds") return `${Math.round(value)} ms`;
  return formatBytes(Math.round(value));
}

export function bucketTime(window: ChartWindow, index: number, full = false) {
  const date = new Date(window.start + window.step * index);
  const iso = date.toISOString();
  return full
    ? iso.slice(5, 16).replace("T", " ")
    : window.step === 3_600_000
      ? iso.slice(5, 10)
      : iso.slice(11, 16);
}

// Each segment is a contiguous run. Preserve isolated observations as points.
export function plot(values: readonly Reading[], maximum: number) {
  const lines: { line: string; fill: string }[] = [];
  const dots: { x: number; y: number }[] = [];
  let run: { x: number; y: number }[] = [];
  function finish() {
    const first = run[0];
    const last = run.at(-1);
    if (!first || !last) return;
    if (run.length === 1) dots.push(first);
    else {
      const line = "M" + run.map(({ x, y }) => `${x} ${y}`).join("L");
      lines.push({ line, fill: `${line}V100H${first.x}Z` });
    }
    run = [];
  }
  values.forEach((value, index) => {
    if (value == null || !Number.isFinite(value)) return finish();
    run.push({
      x: Math.round((index * 100_000) / Math.max(values.length - 1, 1)) / 100,
      y: Math.round(10_000 * (1 - value / maximum)) / 100,
    });
  });
  finish();
  return { lines, dots };
}
