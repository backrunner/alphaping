type Ipv4Octets = readonly [number, number, number, number];
type Ipv6Parts = readonly [number, number, number, number, number, number, number, number];

const BLOCKED_IPV4_CIDRS: readonly (readonly [number, number])[] = [
  [0x00000000, 8], // 0.0.0.0/8 ("this" network)
  [0x0a000000, 8], // 10.0.0.0/8 (RFC 1918 private)
  [0x64400000, 10], // 100.64.0.0/10 (RFC 6598 CGNAT)
  [0x7f000000, 8], // 127.0.0.0/8 (loopback)
  [0xa9fe0000, 16], // 169.254.0.0/16 (link-local / metadata)
  [0xac100000, 12], // 172.16.0.0/12 (RFC 1918 private)
  [0xc0000000, 24], // 192.0.0.0/24 (IETF protocol assignments)
  [0xc0000200, 24], // 192.0.2.0/24 (TEST-NET-1)
  [0xc0586300, 24], // 192.88.99.0/24 (deprecated 6to4 relay anycast)
  [0xc0a80000, 16], // 192.168.0.0/16 (RFC 1918 private)
  [0xc6120000, 15], // 198.18.0.0/15 (benchmarking)
  [0xc6336400, 24], // 198.51.100.0/24 (TEST-NET-2)
  [0xcb007100, 24], // 203.0.113.0/24 (TEST-NET-3)
  [0xe0000000, 4], // 224.0.0.0/4 (multicast)
  [0xf0000000, 4], // 240.0.0.0/4 (reserved + 255.255.255.255 broadcast)
];

const DNS_LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function parseIpv4(input: string): Ipv4Octets | null {
  const parts = input.split(".");
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) return null;
    const value = Number(part);
    if (value < 0 || value > 255) return null;
    octets.push(value);
  }
  const [a, b, c, d] = octets;
  if (a === undefined || b === undefined || c === undefined || d === undefined) return null;
  return [a, b, c, d];
}

export function isPublicIpv4(octets: Ipv4Octets): boolean {
  const ip = (((octets[0] << 24) >>> 0) + (octets[1] << 16) + (octets[2] << 8) + octets[3]) >>> 0;
  for (const [base, prefixLength] of BLOCKED_IPV4_CIDRS) {
    const mask = prefixLength === 0 ? 0 : (0xffffffff << (32 - prefixLength)) >>> 0;
    if ((ip & mask) >>> 0 === (base & mask) >>> 0) return false;
  }
  return true;
}

function parseHexWords(section: string, allowTrailingIpv4: boolean): number[] | null {
  if (section === "") return [];
  const rawSegments = section.split(":");
  const words: number[] = [];
  for (let index = 0; index < rawSegments.length; index += 1) {
    const segment = rawSegments[index];
    if (segment === undefined || segment === "") return null;
    if (allowTrailingIpv4 && index === rawSegments.length - 1 && segment.includes(".")) {
      const ipv4 = parseIpv4(segment);
      if (ipv4 === null) return null;
      words.push(((ipv4[0] << 8) | ipv4[1]) & 0xffff, ((ipv4[2] << 8) | ipv4[3]) & 0xffff);
      continue;
    }
    if (!/^[0-9a-f]{1,4}$/i.test(segment)) return null;
    words.push(Number.parseInt(segment, 16));
  }
  return words;
}

export function parseIpv6(input: string): Ipv6Parts | null {
  let raw = input;
  if (raw.startsWith("[") || raw.endsWith("]")) {
    if (!raw.startsWith("[") || !raw.endsWith("]")) return null;
    raw = raw.slice(1, -1);
  }
  if (raw.length === 0 || raw.includes("%")) return null;

  const halves = raw.split("::");
  if (halves.length > 2) return null;

  let words: number[];
  if (halves.length === 2) {
    const left = parseHexWords(halves[0] ?? "", false);
    const right = parseHexWords(halves[1] ?? "", true);
    if (left === null || right === null || left.length + right.length >= 8) return null;
    const zeroFill = Array.from({ length: 8 - left.length - right.length }, () => 0);
    words = [...left, ...zeroFill, ...right];
  } else {
    const parsed = parseHexWords(halves[0] ?? "", true);
    if (parsed === null || parsed.length !== 8) return null;
    words = parsed;
  }

  const [p0, p1, p2, p3, p4, p5, p6, p7] = words;
  if (
    p0 === undefined ||
    p1 === undefined ||
    p2 === undefined ||
    p3 === undefined ||
    p4 === undefined ||
    p5 === undefined ||
    p6 === undefined ||
    p7 === undefined
  ) {
    return null;
  }
  return [p0, p1, p2, p3, p4, p5, p6, p7];
}

export function isPublicIpv6(parts: Ipv6Parts): boolean {
  // Require IANA Global Unicast 2000::/3 (blocks ::/128, ::1/128, ::/96, ::ffff:0:0/96,
  // 64:ff9b::/96, 100::/64, fc00::/7, fe80::/10, ff00::/8, and unassigned blocks).
  if ((parts[0] & 0xe000) !== 0x2000) return false;

  // Block 2001:0000::/23 IETF protocol assignments (Teredo 2001::/32, benchmarking 2001:2::/48, ORCHIDv2)
  if (parts[0] === 0x2001 && (parts[1] & 0xfe00) === 0x0000) return false;

  // Block 2001:db8::/32 documentation (RFC 3849) and 3fff::/20 documentation (RFC 9637)
  if (parts[0] === 0x2001 && parts[1] === 0x0db8) return false;
  if (parts[0] === 0x3fff && (parts[1] & 0xf000) === 0x0000) return false;

  // Block 6to4 2002::/16 when its embedded IPv4 address is non-public
  if (parts[0] === 0x2002) {
    return isPublicIpv4([
      (parts[1] >> 8) & 0xff,
      parts[1] & 0xff,
      (parts[2] >> 8) & 0xff,
      parts[2] & 0xff,
    ]);
  }

  return true;
}

function extractRawAuthorityHost(rawUrl: string): string | null {
  const match = /^[a-z][a-z0-9+.-]*:[\\/]{2}([^/?#\\]*)/i.exec(rawUrl.trim());
  const authority = match?.[1];
  if (!authority || authority.includes("@")) return null;
  if (authority.startsWith("[")) {
    const closeIndex = authority.indexOf("]");
    if (closeIndex === -1) return null;
    const remainder = authority.slice(closeIndex + 1);
    if (remainder !== "" && !/^:\d+$/.test(remainder)) return null;
    return authority.slice(0, closeIndex + 1);
  }
  const parts = authority.split(":");
  if (parts.length > 2) return null;
  if (parts.length === 2 && parts[1] !== "" && !/^\d+$/.test(parts[1] ?? "")) return null;
  return parts[0] ?? null;
}

export function isPublicEndpointHost(hostname: string, rawHost?: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower.length === 0) return false;

  if (lower.startsWith("[") || lower.endsWith("]") || lower.includes(":")) {
    if (!lower.startsWith("[") || !lower.endsWith("]")) return false;
    const ipv6 = parseIpv6(lower);
    return ipv6 !== null && isPublicIpv6(ipv6);
  }

  const ipv4 = parseIpv4(lower);
  if (ipv4 !== null) {
    if (rawHost !== undefined && rawHost.toLowerCase() !== lower) return false;
    return isPublicIpv4(ipv4);
  }

  if (rawHost !== undefined && rawHost.includes("%")) return false;

  const normalized = lower.replace(/\.$/, "");
  if (normalized.length === 0 || normalized.length > 253 || !normalized.includes(".")) {
    return false;
  }
  if (
    normalized === "localhost" ||
    normalized.endsWith(".localhost") ||
    normalized.endsWith(".local") ||
    normalized.endsWith(".internal") ||
    normalized.endsWith(".localdomain")
  ) {
    return false;
  }

  const labels = normalized.split(".");
  for (const label of labels) {
    if (!DNS_LABEL_PATTERN.test(label)) return false;
  }
  const tld = labels.at(-1);
  if (!tld || /^(?:\d+|0x[0-9a-f]+)$/.test(tld)) return false;

  return true;
}

export function assertPublicHttpsUrl(url: URL, rawInput: string): void {
  const rawHost = extractRawAuthorityHost(rawInput);
  if (rawHost === null || !isPublicEndpointHost(url.hostname, rawHost)) {
    throw new Error("blocked_notification_url");
  }
}
