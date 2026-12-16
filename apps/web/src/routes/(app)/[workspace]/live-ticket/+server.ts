import { dashboardTicket } from "#lib/server/dashboard-ticket.ts";
import type { RequestHandler } from "./$types";
import { error } from "@sveltejs/kit";
export const POST: RequestHandler = ({ request, params, locals }) => {
  if (!locals.session) throw error(404, "Not found");
  return dashboardTicket(request, params.workspace, locals.session.user.id);
};
