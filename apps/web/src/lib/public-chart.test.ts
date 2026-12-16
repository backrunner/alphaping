import { describe, expect, it } from "vitest";
import { bucketTime, chartValue, machineSeries, plot, statistics } from "./public-chart.js";

describe("public time series", () => {
  it("keeps missing periods, zero readings and isolated samples distinct", () => {
    const data = { start: Date.UTC(2026, 0, 1, 23, 55), step: 300_000, count: 4 };
    const point = {
      at: data.start,
      cpuAveragePermille: 0,
      cpuMaxPermille: 150,
      memoryAverageBytes: 512,
      storageMaxBytes: 2048,
      downloadBytes: 0,
      uploadBytes: 55,
    };
    const series = machineSeries({
      ...data,
      range: "1h",
      points: [
        point,
        { ...point, at: data.start + 600_000, cpuAveragePermille: 210, cpuMaxPermille: 420 },
      ],
    });
    expect(series.cpu[0]?.values).toEqual([0, null, 210, null]);
    expect(series.cpu[0]?.peak).toBe(420);
    expect(series.network[1]?.values).toEqual([55, null, 55, null]);
    expect(statistics([0, null, 210, null])).toEqual({
      average: 105,
      peak: 210,
      total: 210,
      count: 2,
    });
    expect(series.network.map(({ values }) => statistics(values))).toEqual([
      { average: 0, peak: 0, total: 0, count: 2 },
      { average: 55, peak: 55, total: 110, count: 2 },
    ]);
    expect(statistics([null, null])).toBeNull();
    expect(chartValue(0, "bytes")).toBe("0 B");
    expect(chartValue(null, "bytes")).toBe("—");
    expect(bucketTime(data, 1, true)).toBe("01-02 00:00");
    expect(plot([0, null, 210, null], 1000).dots).toHaveLength(2);
  });
  it("never draws across a gap or fills a gap to the baseline", () => {
    const paths = plot([1, 2, null, 3, 4], 4);
    expect(paths.lines.map((line) => line.line)).toEqual(["M0 75L250 50", "M750 25L1000 0"]);
    expect(paths.lines[1]?.fill).toBe("M750 25L1000 0V100H750Z");
    expect(plot([null, null], 1)).toEqual({ lines: [], dots: [] });
  });
});
