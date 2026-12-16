import { env } from "cloudflare:workers";
import {
  MAX_DASHBOARD_TOPICS,
  sealDashboardTicket,
  isPublicResourceSlug,
} from "@alphaping/contracts";
import {
  publicDashboardScope,
  memberDashboardScope,
  PublicStatusNotFoundError,
  MachineNotFoundError,
} from "@alphaping/db";
import { json } from "@sveltejs/kit";
import { clientKey } from "./auth-rate-limit.js";

export function liveOrigin(value: string): string | null {
  if (value.length > 256) return null;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (
    parsed.protocol !== "wss:" ||
    parsed.username !== "" ||
    parsed.password !== "" ||
    parsed.pathname !== "/" ||
    parsed.search !== "" ||
    parsed.hash !== ""
  ) {
    return null;
  }
  return `${parsed.protocol}//${parsed.host}`;
}

const headers = { "cache-control": "private, no-store", "x-robots-tag": "noindex" };

export async function dashboardTicket(request: Request, slug: string, userId: string | null) {
  const denied = () => json({ available: false }, { status: 404, headers });
  const origin = liveOrigin(env.LIVE_ORIGIN);
  if (!origin || !env.LIVE_TICKET_SECRET) return json({ available: false }, { headers });
  if (
    request.headers.get("content-type") !== "application/json" ||
    request.headers.get("origin") !== new URL(request.url).origin
  )
    return denied();
  const ids: unknown = await request.json().catch(() => null);
  if (
    !Array.isArray(ids) ||
    ids.length < 1 ||
    ids.length > MAX_DASHBOARD_TOPICS ||
    !ids.every(
      (id: unknown): id is string =>
        typeof id === "string" &&
        id.length > 0 &&
        id.length <= 128 &&
        (userId !== null || isPublicResourceSlug(id)),
    ) ||
    new Set(ids).size !== ids.length
  )
    return denied();
  try {
    if (
      env.AUTH_EDGE_RATE_LIMITER &&
      !(
        await env.AUTH_EDGE_RATE_LIMITER.limit({
          key: "dashboard:" + clientKey(request.headers),
        })
      ).success
    )
      return json({ available: false }, { status: 429, headers });
    const claims =
      userId === null
        ? await publicDashboardScope(env.CONTROL_DB, slug, ids)
        : await memberDashboardScope(env.CONTROL_DB, slug, userId, ids);
    return json(
      {
        available: true,
        url: origin + "/v1/dashboard",
        ...(await sealDashboardTicket(claims, env.LIVE_TICKET_SECRET)),
      },
      { headers },
    );
  } catch (cause) {
    if (cause instanceof PublicStatusNotFoundError || cause instanceof MachineNotFoundError)
      return denied();
    return json({ available: false }, { status: 503, headers });
  }
}
