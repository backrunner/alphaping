import { describe, expect, it } from "vitest";

import {
  isPublicResourceSlug,
  isPublicWorkspaceSlug,
  publicStatusAppearance,
  publicStatusText,
} from "./public-status-privacy.js";
import { normalizeSiteAppearance } from "./site-appearance.js";

describe("guest status text", () => {
  it.each([
    "Gateway 192.0.2.2:8080",
    "192.0.2.0/24",
    "10.0.0.1",
    "192 . 0 . 2 . 1",
    "１９２．０．２．１０",
    "192\u200b.0.2.10",
    "192%2e0%2e2%2e1",
    "192%252e0%252e2%252e1",
    "192-0-2-1",
    "0177.0.0.1",
    "127.1",
    "2130706433",
    "0x7f000001",
    "2001:0DB8:0000:0000:0000:0000:0000:0001",
    "backend [2001:db8::1]:443",
    "::ffff:192.0.2.1",
    "fe80::a%eth0",
    "2001-db8-1",
    "Edge ::1",
    "origin.internal",
    "https://private.example.test/health",
    "tcp://backend:5432",
    "Authorization: Bearer simulated",
    "X-Api-Key: sample",
    "ops@example.test",
    "6864582e-fc8b-4a15-b17e-a469e2c43c48",
    "agent_id=abc",
    "密码为示例",
  ])("drops the whole sensitive field %s", (value) => {
    expect(publicStatusText(value, "Machine")).toBe("Machine");
  });

  it.each([
    "Singapore edge",
    "API v2",
    "Elevated latency. Recovery in progress.",
    "服务正常。正在监控",
    "99% available",
  ])("keeps ordinary copy %s", (value) => {
    expect(publicStatusText(value)).toBe(value);
  });

  it("only accepts public route identifiers", () => {
    expect(isPublicWorkspaceSlug("status-ops")).toBe(true);
    expect(isPublicWorkspaceSlug("ip-192-0-2-21")).toBe(false);
    expect(isPublicWorkspaceSlug("192.0.2.1")).toBe(false);
    expect(isPublicResourceSlug("node-2001-db8-1")).toBe(false);
    expect(isPublicResourceSlug("fb15cc32ae70428da52c54ab2424732c")).toBe(true);
  });

  it.each([
    "https://192.0.2.1/logo.svg",
    "https://[::1]/logo.svg",
    "https://2130706433/logo.svg",
    "https://cdn.example.test/192.0.2.10/logo.png",
    "https://cdn.example.test/logo.svg?sig=demo",
    "https://origin.internal/logo.svg",
    "/images/%31%39%32.0.2.1.svg",
    "/images/192-0-2-1.svg",
  ])("withholds unsafe logo %s", (logoUrl) => {
    expect(publicStatusAppearance(normalizeSiteAppearance({ logoUrl })).logoUrl).toBe("");
  });
});
