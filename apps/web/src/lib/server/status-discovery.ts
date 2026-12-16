import { env } from "cloudflare:workers";
import { loadPublicStatusIndex, PublicStatusNotFoundError } from "@alphaping/db";
import { error, type RequestHandler } from "@sveltejs/kit";
import {
  PUBLIC_MACHINE_PAGE_SIZE,
  PUBLIC_STATUS_SERVICE_PAGE_SIZE,
} from "#lib/public-status-view.ts";

const headers = {
  "cache-control": "public, max-age=30, must-revalidate",
  "x-robots-tag": "noindex",
};

export const statusDiscovery: RequestHandler = async ({ locals, url }) => {
  const route = locals.domainRoute;
  if (route?.kind !== "status") throw error(404, "Not found");
  if (!env.CONTROL_DB) throw error(503, "Status data is unavailable");
  const sitemap = url.pathname === "/sitemap.xml";
  const index = await loadPublicStatusIndex(env.CONTROL_DB, route.workspace, sitemap).catch(
    (cause: unknown) => {
      if (cause instanceof PublicStatusNotFoundError) throw error(404, "Not found");
      throw error(503, "Status data is unavailable");
    },
  );
  if (!sitemap) {
    // A crawler must be able to read the noindex directive on the HTML itself.
    const link = index.indexing === "off" ? "" : `Sitemap: ${url.origin}/sitemap.xml\n`;
    return new Response("User-agent: *\nAllow: /\n" + link, {
      headers: { ...headers, "content-type": "text/plain; charset=utf-8" },
    });
  }
  if (index.indexing === "off") throw error(404, "Not found");
  const base = "/status/" + route.workspace;
  const paths = ["/"];
  for (
    let offset = PUBLIC_STATUS_SERVICE_PAGE_SIZE;
    offset < index.services.length;
    offset += PUBLIC_STATUS_SERVICE_PAGE_SIZE
  ) {
    paths.push(`/?servicePage=${offset / PUBLIC_STATUS_SERVICE_PAGE_SIZE + 1}`);
  }
  if (index.machines.length) paths.push(base + "/machines");
  for (
    let offset = PUBLIC_MACHINE_PAGE_SIZE;
    offset < index.machines.length;
    offset += PUBLIC_MACHINE_PAGE_SIZE
  ) {
    paths.push(`${base}/machines?page=${offset / PUBLIC_MACHINE_PAGE_SIZE + 1}`);
  }
  for (const slug of index.machines) paths.push(`${base}/machines/${slug}`);
  for (const slug of index.services) paths.push(`${base}/services/${slug}`);
  const entries = paths.map((path) => {
    const href = new URL(path, url.origin).href
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
    return `<url><loc>${href}</loc></url>`;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries.join("")}</urlset>`;
  return new Response(xml, {
    headers: { ...headers, "content-type": "application/xml; charset=utf-8" },
  });
};
