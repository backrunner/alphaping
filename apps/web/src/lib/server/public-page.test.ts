import { describe, expect, it } from "vitest";
import { defaultSiteAppearance } from "@alphaping/contracts";
import { statusHome, statusMetadata } from "./public-page.js";

const status = { kind: "status", workspace: "operations" } as const;
const origin = "https://status.example.test";
const overview = {
  workspace: { slug: "operations", name: "Operations" },
  dashboard: {
    name: "Public",
    appearance: { ...defaultSiteAppearance, indexing: "overview" as const, title: "Fleet" },
  },
  stale: false,
  snapshotAt: 1,
  machines: [],
  services: [],
  incidents: [],
  announcements: [],
  updatedAt: 1,
  overallState: "healthy" as const,
  servicePagination: { page: 1, pageSize: 25, pageCount: 2, total: 30, from: 1, to: 25 },
};

describe("status URLs and indexing", () => {
  it("reserves the domain root for the matching status workspace", () => {
    expect(statusHome(status, "operations")).toBe("/");
    expect(statusHome(status, "other")).toBe("/status/other");
    expect(statusHome(null, "operations")).toBe("/status/operations");
    expect(
      statusHome({ kind: "machine", workspace: "operations", resource: "only" }, "operations"),
    ).toBe("/status/operations");
    const canonical = statusMetadata(overview, new URL(origin), status);
    expect(canonical.seo).toMatchObject({
      canonical: origin + "/",
      robots: "index, follow",
      site: "Fleet",
    });
    expect(
      statusMetadata(overview, new URL(origin + "/status/operations"), null).seo.canonical,
    ).toBe(origin + "/status/operations");
  });

  it("keeps stale, private-by-default and noncanonical views out of search", () => {
    expect(statusMetadata({ ...overview, stale: true }, new URL(origin), status).seo.robots).toBe(
      "noindex",
    );
    expect(
      statusMetadata({ ...overview, dashboard: { name: "Legacy" } }, new URL(origin), status).seo
        .robots,
    ).toBe("noindex");
    const variant = statusMetadata(overview, new URL(origin + "/?token=example"), status);
    expect(variant.seo.robots).toBe("noindex");
    expect(variant.seo.canonical).toBe(origin + "/");
    const second = { ...overview, servicePagination: { ...overview.servicePagination, page: 2 } };
    const url = new URL(origin + "/?servicePage=2");
    expect(statusMetadata(second, url, status).seo.robots).toBe("noindex");
    const all = {
      ...second,
      dashboard: {
        ...second.dashboard,
        appearance: { ...defaultSiteAppearance, indexing: "all" as const },
      },
    };
    expect(statusMetadata(all, url, status).seo).toMatchObject({
      canonical: url.href,
      robots: "index, follow",
    });
  });
});
