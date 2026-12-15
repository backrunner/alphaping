export const billingCycles = {
  unset: "Not set",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  quarterly: "Quarterly",
  semiannual: "Every six months",
  annual: "Yearly",
  once: "One-time",
} as const;

export const trafficUnits = { GB: 1e9, TB: 1e12, GiB: 1024 ** 3, TiB: 1024 ** 4 } as const;
export const trafficDirections = {
  both: "Upload + download",
  upload: "Upload only",
  download: "Download only",
} as const;

export interface MachineBilling {
  price: string;
  currency: string;
  cycle: keyof typeof billingCycles;
  renewalDate: string;
  renewalAnchorDay: number;
  trafficLimit: string;
  trafficUnit: keyof typeof trafficUnits;
  trafficDirection: keyof typeof trafficDirections;
  trafficReset: "monthly" | "cycle";
  resetDay: number;
}

export const emptyBilling: MachineBilling = {
  price: "",
  currency: "USD",
  cycle: "unset",
  renewalDate: "",
  renewalAnchorDay: 0,
  trafficLimit: "",
  trafficUnit: "TB",
  trafficDirection: "both",
  trafficReset: "monthly",
  resetDay: 1,
};

export class BillingValidationError extends Error {}

function option<T extends string>(value: unknown, options: Record<T, unknown>, field: string): T {
  if (typeof value !== "string" || !Object.hasOwn(options, value)) {
    throw new BillingValidationError(`Choose a valid ${field}.`);
  }
  return value as T;
}

export function isBillingDate(value: string): boolean {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && isoDay(time) === value;
}

export function trafficLimitBytes(billing: MachineBilling): number {
  return Math.round(Number(billing.trafficLimit) * trafficUnits[billing.trafficUnit]);
}

export function normalizeBilling(input: Record<string, unknown>): MachineBilling | null {
  const price = String(input.price ?? "").trim();
  const currency = String(input.currency ?? emptyBilling.currency)
    .trim()
    .toUpperCase();
  const renewalDate = String(input.renewalDate ?? "").trim();
  const cycle = option(input.cycle ?? emptyBilling.cycle, billingCycles, "billing cycle");
  if (price && !/^\d{1,12}(?:\.\d{1,4})?$/.test(price)) {
    throw new BillingValidationError(
      "Enter a non-negative price with up to 12 digits and 4 decimal places.",
    );
  }
  if (
    price &&
    (!/^[A-Z]{3}$/.test(currency) || !Intl.supportedValuesOf("currency").includes(currency))
  ) {
    throw new BillingValidationError("Choose a supported three-letter currency code.");
  }
  if (renewalDate && !isBillingDate(renewalDate)) {
    throw new BillingValidationError("Enter a valid renewal date.");
  }
  const trafficLimit = String(input.trafficLimit ?? "").trim();
  if (!price && !renewalDate && cycle === "unset" && !trafficLimit) return null;
  const base = {
    ...emptyBilling,
    price,
    currency: price ? currency : emptyBilling.currency,
    cycle,
    renewalDate,
    renewalAnchorDay: renewalDay(renewalDate, Number(input.renewalAnchorDay)),
  };
  if (!trafficLimit) return base;
  const trafficUnit = option(
    input.trafficUnit ?? emptyBilling.trafficUnit,
    trafficUnits,
    "traffic unit",
  );
  const trafficDirection = option(
    input.trafficDirection ?? emptyBilling.trafficDirection,
    trafficDirections,
    "traffic direction",
  );
  const trafficReset = option(
    input.trafficReset ?? emptyBilling.trafficReset,
    { monthly: true, cycle: true },
    "traffic reset",
  );
  if (
    !/^\d{1,7}(?:\.\d{1,3})?$/.test(trafficLimit) ||
    Number(trafficLimit) <= 0 ||
    Number(trafficLimit) * trafficUnits[trafficUnit] > Number.MAX_SAFE_INTEGER
  ) {
    throw new BillingValidationError(
      "Enter a positive traffic limit with up to 3 decimals and at most 9,007 TB.",
    );
  }
  if (trafficReset === "cycle" && (!renewalDate || cycle === "unset" || cycle === "once")) {
    throw new BillingValidationError(
      "Set a renewal date and recurring billing cycle, or choose a monthly traffic reset.",
    );
  }
  const resetDay = trafficReset === "cycle" ? 1 : Number(input.resetDay ?? 1);
  if (!Number.isInteger(resetDay) || resetDay < 1 || resetDay > 31) {
    throw new BillingValidationError("Choose a traffic reset day from 1 to 31.");
  }
  return { ...base, trafficLimit, trafficUnit, trafficDirection, trafficReset, resetDay };
}

export function readMachineBilling(raw: string | null): MachineBilling | null {
  if (!raw || raw.length > 512) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? normalizeBilling({ ...parsed })
      : null;
  } catch {
    return null;
  }
}

export const billingDayMs = 86_400_000;
const cycleMonths = { monthly: 1, quarterly: 3, semiannual: 6, annual: 12 } as const;

export function isoDay(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

function monthIndex(date: Date): number {
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
}

function inMonth(month: number, day: number): number {
  const year = Math.floor(month / 12);
  const index = month % 12;
  const last = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
  return Date.UTC(year, index, Math.min(day, last));
}

// Preserve the original schedule when advancing Jan 31 through a shorter month.
// Manual changes only keep an anchor that actually produces the selected date.
function renewalDay(date: string, preferred: number): number {
  if (!date) return 0;
  const current = new Date(date);
  return Number.isInteger(preferred) &&
    preferred > 0 &&
    preferred <= 31 &&
    inMonth(monthIndex(current), preferred) === current.getTime()
    ? preferred
    : current.getUTCDate();
}

export function nextRenewal(
  date: string,
  cycle: MachineBilling["cycle"],
  preferred = 0,
): string | null {
  if (!isBillingDate(date) || cycle === "unset" || cycle === "once") return null;
  const anchor = new Date(date);
  const next =
    cycle === "daily" || cycle === "weekly"
      ? anchor.getTime() + (cycle === "daily" ? 1 : 7) * billingDayMs
      : inMonth(monthIndex(anchor) + cycleMonths[cycle], renewalDay(date, preferred));
  return new Date(next).getUTCFullYear() <= 9999 ? isoDay(next) : null;
}

// The recorded renewal stays overdue until someone changes it. Only the quota window rolls.
export function trafficPeriod(
  billing: MachineBilling,
  now: number,
): { start: number; end: number } {
  const current = monthIndex(new Date(now));
  let month = current;
  let day = billing.resetDay;
  let months = 1;
  if (billing.trafficReset === "cycle") {
    const anchor = new Date(billing.renewalDate);
    const cycle = billing.cycle;
    if (cycle === "daily" || cycle === "weekly") {
      const step = (cycle === "daily" ? 1 : 7) * billingDayMs;
      const start = anchor.getTime() + Math.floor((now - anchor.getTime()) / step) * step;
      return { start, end: start + step };
    }
    if (cycle === "unset" || cycle === "once")
      throw new BillingValidationError("Recurring cycle required.");
    months = cycleMonths[cycle];
    day = renewalDay(billing.renewalDate, billing.renewalAnchorDay);
    const origin = monthIndex(anchor);
    month = origin + Math.floor((current - origin) / months) * months;
  }
  if (inMonth(month, day) > now) month -= months;
  return { start: inMonth(month, day), end: inMonth(month + months, day) };
}
