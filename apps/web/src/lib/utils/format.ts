export function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KiB", "MiB", "GiB", "TiB"] as const;
  const exponent = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  const scaled = value / 1024 ** exponent;
  return `${scaled >= 100 ? scaled.toFixed(0) : scaled.toFixed(1)} ${units[exponent]}`;
}

export function formatRate(value: number): string {
  return `${formatBytes(value)}/s`;
}

export function formatPercent(permille: number): string {
  return `${(permille / 10).toFixed(1)}%`;
}

export function formatRelativeTime(timestamp: number | null): string {
  if (timestamp === null) return "Never";
  const seconds = Math.max(0, Math.round((Date.now() - timestamp) / 1_000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function formatLocalDateTimeInput(timestamp: number | null): string {
  if (timestamp === null || !Number.isFinite(timestamp)) return "";
  const offsetMinutes = new Date(timestamp).getTimezoneOffset();
  return new Date(timestamp - offsetMinutes * 60_000).toISOString().slice(0, 16);
}

const LOCAL_DATETIME_INPUT_PATTERN = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2}))?$/;

export function parseLocalDateTimeInput(
  value: string,
  timezoneOffsetMinutes: number,
): number | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  const match = LOCAL_DATETIME_INPUT_PATTERN.exec(trimmed);
  if (!match) return Number.NaN;
  const isoUtc = `${match[1]}:${match[2] ?? "00"}Z`;
  const localWallClock = Date.parse(isoUtc);
  if (
    !Number.isFinite(localWallClock) ||
    new Date(localWallClock).toISOString().slice(0, 19) !== isoUtc.slice(0, 19)
  ) {
    return Number.NaN;
  }
  return localWallClock + timezoneOffsetMinutes * 60_000;
}

// Each datetime-local value has its own offset, including across DST boundaries.
export function localDateTime(value: string) {
  const date = new Date(value);
  const timestamp = date.getTime();
  const offset = Number.isFinite(timestamp) ? date.getTimezoneOffset() : 0;
  const error =
    value && parseLocalDateTimeInput(value, offset) !== timestamp
      ? "Choose a valid local date and time."
      : "";
  return { timestamp, offset, error };
}

export function announcementEndError(start: number, end: number): string {
  if (!Number.isFinite(start) || !Number.isFinite(end)) return "";
  if (end <= start) return "Expiry must be after the start time.";
  if (end - start > 365 * 86_400_000) return "An announcement can last up to 365 days.";
  return "";
}
