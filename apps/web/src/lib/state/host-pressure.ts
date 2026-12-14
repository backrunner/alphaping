import type { HostPressure, MachineState } from "@alphaping/contracts";

export const PRESSURE_FRESH_MS = 300_000;

type PressureSnapshot = HostPressure & { observedAt: number | null; state: MachineState };

export function assessHostPressure(sample: PressureSnapshot, now: number) {
  const median = sample.cpuStealMedian5mPermille;
  const balloon = (sample.balloonBytes ?? 0) > 0;
  const available =
    sample.cpuStealPermille !== null ||
    median !== null ||
    sample.balloonBytes !== null ||
    sample.virtioBalloonAttached !== null ||
    sample.cpuPressure10sPermille !== null ||
    sample.cpuUserPermille !== null ||
    sample.cpuSystemPermille !== null ||
    sample.cpuIowaitPermille !== null;
  if (!available || sample.observedAt === null) return null;
  if (
    sample.state === "offline" ||
    sample.state === "unknown" ||
    Math.abs(now - sample.observedAt) >= PRESSURE_FRESH_MS
  ) {
    return { level: "stale", label: "Stale sample" };
  }
  if (median !== null && median >= 50) {
    const high = median >= 100;
    return {
      level: high ? "high" : "elevated",
      label: balloon
        ? "Possible oversubscription"
        : high
          ? "High CPU contention"
          : "CPU contention",
    };
  }
  if (balloon) return { level: "memory", label: "Balloon in use" };
  if (median === null) return { level: "unknown", label: "Limited data" };
  return { level: "low", label: "Low median steal" };
}
