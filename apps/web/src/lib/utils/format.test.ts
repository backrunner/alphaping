import { describe, expect, it } from "vitest";
import { announcementEndError, localDateTime, parseLocalDateTimeInput } from "./format.ts";

describe("local form dates", () => {
  it("uses each endpoint's offset when the same hour occurs twice", () => {
    const value = "2026-11-01T01:30";
    const start = parseLocalDateTimeInput(value, 240)!;
    const end = parseLocalDateTimeInput(value, 300)!;
    expect(end - start).toBe(3_600_000);
    expect(announcementEndError(start, end)).toBe("");
    expect(announcementEndError(end, start)).toContain("after");
  });

  it("round trips dates in the browser's timezone and rejects normalized dates", () => {
    for (const value of ["2026-01-14T09:15", "2026-07-14T09:15:41"]) {
      const { offset, timestamp, error } = localDateTime(value);
      expect(error).toBe("");
      expect(parseLocalDateTimeInput(value, offset)).toBe(timestamp);
    }
    expect(localDateTime("2026-02-30T09:00").error).not.toBe("");
    expect(localDateTime("").error).toBe("");
  });

  it("allows the full announcement duration but excludes empty and overlong intervals", () => {
    const year = 365 * 86_400_000;
    expect(announcementEndError(0, 0)).toContain("after");
    expect(announcementEndError(0, year)).toBe("");
    expect(announcementEndError(0, year + 60_000)).toContain("365");
  });
});
