import { env } from "cloudflare:workers";
import { loadMachineTraffic, MachineNotFoundError } from "@alphaping/db";
import { json } from "@sveltejs/kit";

import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ locals, params }) => {
  const headers = { "cache-control": "private, no-store" };
  const missing = () => json({ message: "Not found" }, { status: 404, headers });
  if (!locals.session || !env.CONTROL_DB) return missing();
  try {
    const usage = await loadMachineTraffic(
      env.CONTROL_DB,
      env.TELEMETRY_DB,
      params.workspace,
      locals.session.user.id,
      params.machineId,
    );
    return json(usage, { headers });
  } catch (cause) {
    if (cause instanceof MachineNotFoundError) return missing();
    throw cause;
  }
};
