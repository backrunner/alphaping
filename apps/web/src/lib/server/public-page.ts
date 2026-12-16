import type {
  PublicMachineStatusPage,
  PublicMachinesStatusPage,
  PublicServiceStatusPage,
} from "@alphaping/db";
import type { ServerLoadEvent } from "@sveltejs/kit";
import { PUBLIC_MACHINE_PAGE_SIZE, type PublicStatusView } from "#lib/public-status-view.ts";
import type { DomainRoute } from "./domain-routing.js";
import type { LoadedPublicStatusView } from "./public-status-snapshot.js";

type StatusPage =
  | LoadedPublicStatusView["page"]
  | PublicMachineStatusPage
  | PublicMachinesStatusPage
  | PublicServiceStatusPage;

export function statusHome(route: DomainRoute | null, slug: string) {
  return route?.kind === "status" && route.workspace === slug ? "/" : `/status/${slug}`;
}

export function statusMetadata(page: StatusPage, url: URL, route: DomainRoute | null) {
  const appearance = page.dashboard.appearance;
  const site = appearance?.title || page.workspace.name;
  const home = statusHome(route, page.workspace.slug);
  const base = `/status/${page.workspace.slug}`;
  const overview = "servicePagination" in page;
  let path = home;
  let title = `${site} status`;
  let description = appearance?.description || overviewDescription(page, site);
  let pageNumber = 1;
  if (overview) {
    pageNumber = page.servicePagination.page;
    if (pageNumber > 1) path += `?servicePage=${pageNumber}`;
  } else if ("machine" in page) {
    path =
      route?.kind === "machine" && url.pathname === "/"
        ? "/"
        : `${base}/machines/${page.machine.slug}`;
    title = `${page.machine.name} status · ${site}`;
    description =
      page.machine.description ||
      (page.history
        ? `Current status, CPU, memory, storage and network history for ${page.machine.name} on ${site}.`
        : `Current machine status for ${page.machine.name} on ${site}.`);
  } else if ("service" in page) {
    path =
      route?.kind === "service" && url.pathname === "/"
        ? "/"
        : `${base}/services/${page.service.slug}`;
    title = `${page.service.name} status · ${site}`;
    description =
      page.service.description ||
      `Availability and response times over the past 24 hours for ${page.service.name} on ${site}.`;
  } else {
    path = `${base}/machines`;
    const requested = Number(url.searchParams.get("page"));
    if (
      Number.isInteger(requested) &&
      requested > 1 &&
      requested <= Math.ceil(page.machines.length / PUBLIC_MACHINE_PAGE_SIZE)
    ) {
      pageNumber = requested;
      path += `?page=${pageNumber}`;
    }
    title = `Machines · ${site} status`;
    description = `Machine status and published resource usage for ${site}.`;
  }
  if (pageNumber > 1) title += ` · Page ${pageNumber}`;
  const allowed =
    appearance?.indexing === "all" ||
    (appearance?.indexing === "overview" && overview && pageNumber === 1);
  // Never copy arbitrary filters, range parameters or legacy resource names into metadata.
  const index = allowed && !(overview && page.stale) && url.pathname + url.search === path;
  return {
    home,
    seo: {
      title,
      site,
      description,
      canonical: new URL(path, url.origin).href,
      robots: index ? "index, follow" : "noindex",
      image: appearance?.logoUrl ? new URL(appearance.logoUrl, url.origin).href : null,
    },
  };
}

function overviewDescription(page: StatusPage, site: string) {
  if (!("servicePagination" in page)) return "";
  const { machines, servicePagination }: PublicStatusView = page;
  if (machines.length && servicePagination.total)
    return `Machine health, service availability and incident updates for ${site}.`;
  if (machines.length) return `Check machine health and published resource usage for ${site}.`;
  if (servicePagination.total) return `Service availability and incident updates for ${site}.`;
  return `Current system status for ${site}.`;
}

export function presentStatusPage<T extends StatusPage>(
  page: T,
  {
    locals,
    url,
    setHeaders,
    depends,
  }: Pick<ServerLoadEvent, "locals" | "url" | "setHeaders" | "depends">,
  headers?: Record<string, string>,
) {
  depends("alphaping:dashboard");
  const metadata = statusMetadata(page, url, locals.domainRoute);
  setHeaders({
    "cache-control": "public, max-age=30, must-revalidate",
    "x-alphaping-status-source": "live",
    ...headers,
    "x-robots-tag": metadata.seo.robots,
  });
  return { ...page, ...metadata };
}
