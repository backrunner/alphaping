import { describe, expect, it } from "vitest";

import {
  assertPublicHttpsUrl,
  isPublicEndpointHost,
  isPublicIpv4,
  isPublicIpv6,
  parseIpv4,
  parseIpv6,
} from "./public-url.js";

describe("public notification URL validation", () => {
  it("blocks private, loopback, CGNAT, benchmarking, link-local, multicast, and reserved IPv4 addresses", () => {
    for (const ip of [
      "0.0.0.0",
      "0.255.255.255",
      "10.0.0.1",
      "100.64.0.1",
      "100.127.255.254",
      "127.0.0.1",
      "127.255.255.254",
      "169.254.169.254",
      "172.16.0.1",
      "172.31.255.254",
      "192.0.0.1",
      "192.0.2.1",
      "192.88.99.1",
      "192.168.1.1",
      "198.18.0.1",
      "198.19.255.254",
      "198.51.100.1",
      "203.0.113.1",
      "224.0.0.1",
      "240.0.0.1",
      "255.255.255.255",
    ]) {
      const parsed = parseIpv4(ip);
      expect(parsed).not.toBeNull();
      expect(parsed && isPublicIpv4(parsed)).toBe(false);
      expect(isPublicEndpointHost(ip)).toBe(false);
    }
  });

  it("rejects non-canonical numeric IPv4 host forms even when WHATWG URL normalizes them to public IPs", () => {
    for (const raw of [
      "https://2130706433/relay",
      "https://134744072/relay",
      "https://0x08080808/relay",
      "https://010.010.010.010/relay",
      "https://8.8.2056/relay",
      "https://127.1/relay",
    ]) {
      const url = new URL(raw);
      expect(() => assertPublicHttpsUrl(url, raw)).toThrow("blocked_notification_url");
    }
  });

  it("blocks non-global, documentation, mapped, IPv4-compatible, discard, and private-6to4 IPv6 literals", () => {
    for (const literal of [
      "[::]",
      "[::1]",
      "[::127.0.0.1]",
      "[::7f00:1]",
      "[::8.8.8.8]",
      "[::ffff:127.0.0.1]",
      "[::ffff:8.8.8.8]",
      "[64:ff9b::8.8.8.8]",
      "[100::1]",
      "[2001::1]",
      "[2001:2::1]",
      "[2001:db8::1]",
      "[2002:7f00:1::1]",
      "[2002:a00:1::1]",
      "[2002:a9fe:a9fe::1]",
      "[2002:6440:1::1]",
      "[3fff::1]",
      "[fc00::1]",
      "[fd12:3456:789a::1]",
      "[fe80::1]",
      "[ff02::1]",
    ]) {
      const parsed = parseIpv6(literal);
      expect(parsed).not.toBeNull();
      expect(parsed && isPublicIpv6(parsed)).toBe(false);
      expect(isPublicEndpointHost(literal)).toBe(false);
    }
  });

  it("blocks localhost, local/internal suffixes, and single-label hostnames", () => {
    for (const host of [
      "",
      "localhost",
      "localhost.",
      "relay.localhost",
      "intranet",
      "mail.local",
      "smtp.internal",
      "localhost.localdomain",
    ]) {
      expect(isPublicEndpointHost(host)).toBe(false);
    }
  });

  it("allows public multi-label domains and public IPv4/IPv6 unicast endpoints", () => {
    for (const raw of [
      "https://api.day.app",
      "https://relay.example.com:8443/v1/send",
      "https://8.8.8.8/relay",
      "https://[2606:4700:4700::1111]/push",
      "https://[2001:4860:4860::8888]:443/push",
    ]) {
      const url = new URL(raw);
      expect(() => assertPublicHttpsUrl(url, raw)).not.toThrow();
    }
  });
});
