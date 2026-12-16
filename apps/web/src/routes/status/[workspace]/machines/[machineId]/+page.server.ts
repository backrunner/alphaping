import { presentStatusPage } from "#lib/server/public-page.ts";
import { env } from "cloudflare:workers";
import { loadPublicMachineStatusPage, PublicStatusNotFoundError } from "@alphaping/db";
import { error } from "@sveltejs/kit";

import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  const { params } = event;
  if (!env.CONTROL_DB) throw error(503, "Cloudflare bindings are unavailable");
  try {
    const page = await loadPublicMachineStatusPage(
      env.CONTROL_DB,
      env.TELEMETRY_DB,
      params.workspace,
      params.machineId,
      Date.now(),
      event.url.searchParams.get("range"),
    );
    return presentStatusPage(page, event);
  } catch (cause) {
    if (cause instanceof PublicStatusNotFoundError) throw error(404, "Machine status not found");
    throw cause;
  }
};
