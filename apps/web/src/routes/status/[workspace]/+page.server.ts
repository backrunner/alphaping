import { env } from "cloudflare:workers";
import { error } from "@sveltejs/kit";

import { loadCachedPublicStatusView } from "#lib/server/public-status-snapshot.ts";

import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params, setHeaders, url }) => {
  if (!env.CONTROL_DB) throw error(503, "Cloudflare bindings are unavailable");
  const loaded = await loadCachedPublicStatusView({
    controlDb: env.CONTROL_DB,
    telemetryDb: env.TELEMETRY_DB,
    origin: url.origin,
    workspaceSlug: params.workspace,
    servicePageParam: url.searchParams.get("servicePage"),
  });
  setHeaders(loaded.headers);
  return loaded.page;
};
