import { describe, expect, it } from "vitest";
import {
  BillingValidationError,
  emptyBilling,
  isoDay,
  normalizeBilling,
  nextRenewal,
  readMachineBilling,
  trafficLimitBytes,
  trafficPeriod,
  type MachineBilling,
} from "./machine-billing.js";

describe("machine billing", () => {
  it("keeps exact decimal prices, including free plans, and separates empty settings", () => {
    expect(normalizeBilling({})).toBeNull();
    expect(normalizeBilling({ ...emptyBilling, currency: "CNY" })).toBeNull();
    for (const [price, currency] of [
      ["0", "JPY"],
      ["123.456", "KWD"],
      ["999999999999.9999", "USD"],
      ["12.30", "CNY"],
    ] as const) {
      expect(normalizeBilling({ price, currency: currency.toLowerCase() })).toEqual({
        ...emptyBilling,
        price,
        currency,
      });
    }
    expect(readMachineBilling('{"price":"2","secret":"ignored"}')).toEqual({
      ...emptyBilling,
      price: "2",
    });
    expect(readMachineBilling("bad json")).toBeNull();
    expect(readMachineBilling('{"price":"3","currency":"invalid"}')).toBeNull();
    expect(trafficLimitBytes({ ...emptyBilling, trafficLimit: "0.125", trafficUnit: "TB" })).toBe(
      125_000_000_000,
    );
    expect(trafficLimitBytes({ ...emptyBilling, trafficLimit: "1.5", trafficUnit: "GiB" })).toBe(
      1_610_612_736,
    );
  });

  it.each([
    { price: "-1" },
    { price: "NaN" },
    { price: "2.00001" },
    { price: "1e5" },
    { currency: "ZZZ", price: "1" },
    { currency: "$", price: "0" },
    { renewalDate: "2026-02-29" },
    { renewalDate: "2026-01-01T00:00Z" },
    { cycle: "constructor" },
    { trafficLimit: "0" },
    { trafficLimit: "-2" },
    { trafficLimit: "10000000" },
    { trafficLimit: "0.0001" },
    { trafficLimit: "1", trafficUnit: "bytes" },
    { trafficLimit: "1", trafficDirection: "sideways" },
    { trafficLimit: "1", resetDay: 32 },
    { trafficLimit: "1", resetDay: 1.5 },
    { trafficLimit: "1", trafficReset: "cycle", cycle: "monthly" },
    { trafficLimit: "1", trafficReset: "cycle", cycle: "once", renewalDate: "2027-01-01" },
  ])("rejects invalid settings %j", (input) => {
    expect(() => normalizeBilling(input)).toThrow(BillingValidationError);
  });

  it("uses half-open UTC windows and the original reset day after a short month", () => {
    const billing = { ...emptyBilling, resetDay: 31 };
    expect(trafficPeriod(billing, Date.parse("2024-02-28T23:59:59.999Z"))).toEqual({
      start: Date.parse("2024-01-31"),
      end: Date.parse("2024-02-29"),
    });
    expect(trafficPeriod(billing, Date.parse("2024-02-29"))).toEqual({
      start: Date.parse("2024-02-29"),
      end: Date.parse("2024-03-31"),
    });
    expect(nextRenewal("2025-01-31", "monthly")).toBe("2025-02-28");
    const advanced = normalizeBilling({
      cycle: "monthly",
      renewalDate: "2025-02-28",
      renewalAnchorDay: "31",
      trafficLimit: "2",
      trafficReset: "cycle",
    })!;
    expect(nextRenewal(advanced.renewalDate, advanced.cycle, advanced.renewalAnchorDay)).toBe(
      "2025-03-31",
    );
    expect(trafficPeriod(advanced, Date.parse("2025-02-10"))).toEqual({
      start: Date.parse("2025-01-31"),
      end: Date.parse("2025-02-28"),
    });
    expect(nextRenewal("2024-02-29", "annual")).toBe("2025-02-28");
    expect(nextRenewal("2024-12-31", "daily")).toBe("2025-01-01");
    expect(nextRenewal("2024-12-31", "once")).toBeNull();
  });

  it.each([
    ["daily", "2025-01-16", "2025-01-17"],
    ["weekly", "2025-01-13", "2025-01-20"],
    ["monthly", "2024-12-20", "2025-01-20"],
    ["quarterly", "2024-10-20", "2025-01-20"],
    ["semiannual", "2024-07-20", "2025-01-20"],
    ["annual", "2024-01-20", "2025-01-20"],
  ] as const)(
    "computes %s periods independently of whether renewal was confirmed",
    (cycle, start, end) => {
      const billing: MachineBilling = {
        ...emptyBilling,
        trafficReset: "cycle",
        renewalDate: "2025-01-20",
        cycle,
      };
      const period = trafficPeriod(billing, Date.parse("2025-01-16"));
      expect([isoDay(period.start), isoDay(period.end)]).toEqual([start, end]);
      expect(trafficPeriod({ ...billing, renewalDate: start }, Date.parse("2025-01-16"))).toEqual(
        period,
      );
    },
  );
});
