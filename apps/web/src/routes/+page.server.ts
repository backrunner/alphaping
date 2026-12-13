import { env } from "cloudflare:workers";
import {
  loadPublicMachineStatusPage,
  loadPublicServiceStatusPage,
  PublicStatusDataError,
  PublicStatusNotFoundError,
} from "@alphaping/db";
import { error, redirect } from "@sveltejs/kit";

import { loadCachedPublicStatusView } from "#lib/server/public-status-snapshot.ts";
import { listUserWorkspaces } from "#lib/server/workspace-lifecycle.ts";

import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, setHeaders, url }) => {
  if (locals.domainRoute?.kind === "admin") {
    if (!locals.session) throw redirect(303, "/login?returnTo=%2F");
    throw redirect(303, `/${locals.domainRoute.workspace}`);
  }
  if (locals.domainRoute) {
    if (!env.CONTROL_DB) throw error(503, "Cloudflare bindings are unavailable");
    const route = locals.domainRoute;
    if (route.kind === "status") {
      const loaded = await loadCachedPublicStatusView({
        controlDb: env.CONTROL_DB,
        telemetryDb: env.TELEMETRY_DB,
        origin: url.origin,
        workspaceSlug: route.workspace,
        servicePageParam: url.searchParams.get("servicePage"),
        extraHeaders: { "x-alphaping-domain-route": route.kind },
      });
      setHeaders(loaded.headers);
      return { kind: "status" as const, page: loaded.page };
    }
    try {
      setHeaders({
        "cache-control": "public, max-age=30, must-revalidate",
        "x-alphaping-domain-route": route.kind,
        "x-alphaping-status-source": "live",
        "x-robots-tag": "noindex",
      });
      if (route.kind === "machine") {
        return {
          kind: "machine" as const,
          page: await loadPublicMachineStatusPage(
            env.CONTROL_DB,
            env.TELEMETRY_DB,
            route.workspace,
            route.resource,
          ),
        };
      }
      return {
        kind: "service" as const,
        page: await loadPublicServiceStatusPage(
          env.CONTROL_DB,
          env.TELEMETRY_DB,
          route.workspace,
          route.resource,
        ),
      };
    } catch (cause) {
      if (cause instanceof PublicStatusNotFoundError) throw error(404, "Status page not found");
      if (cause instanceof PublicStatusDataError) throw error(503, "Status data is unavailable");
      throw cause;
    }
  }
  if (!locals.session) throw redirect(303, "/login");
  if (!env.CONTROL_DB) throw redirect(303, "/login");
  const workspaces = await listUserWorkspaces(env.CONTROL_DB, locals.session.user.id);
  const active = workspaces.filter((workspace) => workspace.deletedAt === null);
  if (active.length === 1 && active[0]) throw redirect(303, `/${active[0].slug}`);
  throw redirect(303, "/workspaces");
};
