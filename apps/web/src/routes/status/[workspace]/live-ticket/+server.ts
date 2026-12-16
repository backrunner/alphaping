import { dashboardTicket } from "#lib/server/dashboard-ticket.ts";
import type { RequestHandler } from "./$types";
export const POST: RequestHandler = ({ request, params }) =>
  dashboardTicket(request, params.workspace, null);
