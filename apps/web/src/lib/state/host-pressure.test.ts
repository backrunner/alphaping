import { parseHostPressure } from "@alphaping/contracts";
import { describe, expect, it } from "vitest";
import { assessHostPressure, PRESSURE_FRESH_MS } from "./host-pressure.js";

const now = 1_800_000_000_000;
const base = { ...parseHostPressure({}), state: "healthy" as const, observedAt: now };

describe("oversubscription signals", () => {
  it("does not infer contention from missing data, a spike, guest load or a bound driver", () => {
    expect(assessHostPressure(base, now)).toBeNull();
    const spike = {
      ...base,
      cpuStealPermille: 850,
      cpuPressure10sPermille: 900,
      virtioBalloonAttached: true,
    };
    expect(assessHostPressure(spike, now)?.level).toBe("unknown");
    expect(
      assessHostPressure({ ...spike, cpuStealMedian5mPermille: 49, balloonBytes: 0 }, now)?.level,
    ).toBe("low");
    expect(assessHostPressure({ ...base, balloonBytes: 4096 }, now)?.level).toBe("memory");
  });

  it("only evaluates sustained CPU steal on fresh samples", () => {
    const elevated = { ...base, cpuStealMedian5mPermille: 50 };
    expect(assessHostPressure(elevated, now)?.level).toBe("elevated");
    expect(assessHostPressure({ ...elevated, balloonBytes: 4096 }, now)?.label).toBe(
      "Possible oversubscription",
    );
    expect(assessHostPressure({ ...elevated, cpuStealMedian5mPermille: 100 }, now)?.level).toBe(
      "high",
    );
    expect(assessHostPressure({ ...elevated, state: "offline" }, now)?.level).toBe("stale");
    expect(assessHostPressure(elevated, now + PRESSURE_FRESH_MS)?.level).toBe("stale");
  });
});
