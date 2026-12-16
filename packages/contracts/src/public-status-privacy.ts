import type { SiteAppearance } from "./site-appearance.js";

// Drop the whole field. Replacing individual address fragments leaves ports,
// host labels, credentials or a second encoded representation in the response.
const sensitiveLabel =
  /(?:authorization|bearer|cookie|password|passwd|secret|token|api[-_ ]?key|private[-_ ]?key|agent[-_ ]?id|stack trace|localhost|密码|密钥|令牌|凭据)/iu;
const addressOrIdentifier =
  /(?:\d{7}|0x[\da-f]+|[a-z0-9_-]{28}|(?:\d{1,5}[-_]){3}\d|(?:[\da-f]{1,4}[-_]){2,}[\da-f]{1,4}(?![a-z0-9])|[a-z0-9]:\d{2,5}\b)/iu;

export function publicStatusText(value: string, fallback = ""): string {
  if (!value || value.length > 8_000) return fallback;
  const text = value.normalize("NFKC").trim();
  if (!text || sensitiveLabel.test(text) || addressOrIdentifier.test(text)) return fallback;
  // Allow ordinary prose and sentence endings, never URL syntax, escaped
  // octets, embedded DNS labels, zero-width controls or IPv6 separators.
  if (
    /[^\p{L}\p{M}\p{N}\p{Zs}\n\r\t.,!?;:()'"’“”&+%_–—、。-]/u.test(text) ||
    /[.。]\s*[\p{N}]|\.[\p{L}\p{M}]|[a-z0-9]。[a-z0-9]|:(?!\s|$)|:\s*:|%[a-f0-9]{2}/iu.test(text) ||
    /(?:\d\s*[-_.。:,]\s*){3}\d/u.test(text)
  )
    return fallback;
  return value;
}

export function isPublicWorkspaceSlug(value: string): boolean {
  return /^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/.test(value) && publicStatusText(value) !== "";
}

export function isPublicResourceSlug(value: string): boolean {
  return /^[a-f0-9]{32}$/.test(value);
}

function publicLogo(value: string): string {
  if (
    !value ||
    !/^(?:https:\/\/[a-z0-9.-]+)?\/[a-z0-9_./-]+$/iu.test(value) ||
    value.startsWith("//")
  )
    return "";
  if (!URL.canParse(value, "https://alphaping.invalid")) return "";
  const url = new URL(value, "https://alphaping.invalid");
  if (
    !value.startsWith("/") &&
    (!/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(url.hostname) ||
      /\.(?:internal|localhost|local|lan|home|corp|private|arpa|invalid|onion)$/i.test(
        url.hostname,
      ))
  )
    return "";
  if (
    sensitiveLabel.test(value) ||
    addressOrIdentifier.test(value) ||
    /\d\.\d|\/\.\.?\//.test(value)
  )
    return "";
  return value;
}

export function publicStatusAppearance(appearance: SiteAppearance): SiteAppearance {
  return {
    title: publicStatusText(appearance.title),
    description: publicStatusText(appearance.description),
    logoUrl: publicLogo(appearance.logoUrl),
    indexing: appearance.indexing,
    palette: appearance.palette,
    mode: appearance.mode,
    density: appearance.density,
  };
}

export function publicContainerState(value: string): string {
  return [
    "created",
    "running",
    "paused",
    "restarting",
    "removing",
    "exited",
    "stopped",
    "dead",
  ].includes(value)
    ? value
    : "unknown";
}

export function publicContainerHealth(value: string): string {
  return ["healthy", "unhealthy", "starting", "none"].includes(value) ? value : "unknown";
}

export function publicIncidentState(
  value: string,
): "investigating" | "identified" | "monitoring" | "resolved" {
  return value === "identified" || value === "monitoring" || value === "resolved"
    ? value
    : "investigating";
}
