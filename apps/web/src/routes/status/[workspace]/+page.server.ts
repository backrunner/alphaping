import { normalizePublicStatusServicePage } from "#lib/public-status-view.ts";
import { presentStatusPage } from "#lib/server/public-page.ts";
import { env } from "cloudflare:workers";
import { error, redirect } from "@sveltejs/kit";

import { loadCachedPublicStatusView } from "#lib/server/public-status-snapshot.ts";

import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  const { params, locals, url } = event;
  if (!env.CONTROL_DB) throw error(503, "Cloudflare bindings are unavailable");
  if (locals.domainRoute?.kind === "status" && locals.domainRoute.workspace === params.workspace) {
    const page = normalizePublicStatusServicePage(url.searchParams.get("servicePage"));
    throw redirect(307, page > 1 ? `/?servicePage=${page}` : "/");
  }
  const loaded = await loadCachedPublicStatusView({
    controlDb: env.CONTROL_DB,
    telemetryDb: env.TELEMETRY_DB,
    origin: url.origin,
    workspaceSlug: params.workspace,
    servicePageParam: url.searchParams.get("servicePage"),
  });
  return presentStatusPage(loaded.page, event, loaded.headers);
};
