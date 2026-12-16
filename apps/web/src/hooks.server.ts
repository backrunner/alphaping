import { env } from "cloudflare:workers";
import { building } from "$app/env";
import { redirect } from "@sveltejs/kit";
import type { Handle } from "@sveltejs/kit/hooks";
import { svelteKitHandler } from "better-auth/svelte-kit";

import { createAuth } from "#lib/server/auth.ts";
import { allowCredentialAttempt, emailFromBetterAuthRequest } from "#lib/server/auth-rate-limit.ts";
import {
  DomainRoutingConfigError,
  domainRouteAllowsPath,
  domainRouteForRequest,
  isStatusDiscoveryPath,
  type DomainRoute,
} from "#lib/server/domain-routing.ts";
import { requestBodyLimit, withBoundedRequestBody } from "#lib/server/request-body.ts";

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
  "permissions-policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
  "referrer-policy": "same-origin",
  "strict-transport-security": "max-age=31536000",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
};

export function requiresPrivateCaching(pathname: string, authenticated: boolean): boolean {
  return (
    authenticated ||
    pathname === "/login" ||
    pathname.startsWith("/setup") ||
    pathname.startsWith("/invite/") ||
    pathname.startsWith("/api/auth")
  );
}

export function isPublicStatusPath(pathname: string): boolean {
  return pathname.startsWith("/status/");
}

export function isPublicDomainRoot(route: DomainRoute | null, pathname: string): boolean {
  return (
    route !== null && route.kind !== "admin" && (pathname === "/" || pathname === "/__data.json")
  );
}

function applySecurityHeaders(response: Response): void {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.headers.set(name, value);
}

export const handle: Handle = async ({ event, resolve }) => {
  const pathname = event.url.pathname;
  event = {
    ...event,
    request: await withBoundedRequestBody(event.request, requestBodyLimit(pathname)),
  };
  event.locals.auth = null;
  event.locals.domainRoute = null;
  event.locals.session = null;
  if (!env.CONTROL_DB) return resolve(event);

  try {
    event.locals.domainRoute = domainRouteForRequest(env.DOMAIN_ROUTES_JSON, event.url.hostname);
  } catch (cause) {
    if (!(cause instanceof DomainRoutingConfigError)) throw cause;
    const response = new Response("Domain routing is unavailable", { status: 503 });
    applySecurityHeaders(response);
    response.headers.set("cache-control", "private, no-store");
    return response;
  }
  if (
    event.locals.domainRoute &&
    !domainRouteAllowsPath(event.locals.domainRoute, event.url.pathname)
  ) {
    const response = new Response("Not found", { status: 404 });
    applySecurityHeaders(response);
    return response;
  }

  if (pathname === "/api/auth/sign-in/email" && event.request.method === "POST") {
    const email = await emailFromBetterAuthRequest(event.request);
    const allowed = await allowCredentialAttempt(
      env.AUTH_EDGE_RATE_LIMITER,
      env.AUTH_ACCOUNT_RATE_LIMITER,
      event.request.headers,
      email,
    );
    if (!allowed) {
      const response = Response.json(
        { message: "Too many sign-in attempts. Try again later." },
        {
          status: 429,
          headers: { "cache-control": "private, no-store", "retry-after": "60" },
        },
      );
      applySecurityHeaders(response);
      return response;
    }
  }

  const setupRoute = pathname.startsWith("/setup");
  if (setupRoute) {
    const response = await resolve(event);
    applySecurityHeaders(response);
    response.headers.set("cache-control", "private, no-store");
    return response;
  }

  if (
    isPublicStatusPath(pathname) ||
    isPublicDomainRoot(event.locals.domainRoute, pathname) ||
    isStatusDiscoveryPath(event.locals.domainRoute, pathname)
  ) {
    const response = await resolve(event);
    if (
      event.isDataRequest ||
      !response.ok ||
      !response.headers.get("content-type")?.includes("text/html")
    ) {
      response.headers.set("x-robots-tag", "noindex");
    }
    applySecurityHeaders(response);
    return response;
  }

  const routeNeedsInstallation = !pathname.includes(".");
  if (routeNeedsInstallation) {
    const installation = await env.CONTROL_DB.prepare(
      "SELECT 1 AS installed FROM installations WHERE state = 'complete' LIMIT 1",
    )
      .first<{ installed: number }>()
      .catch(() => null);
    if (!installation) {
      if (pathname.startsWith("/api/auth")) {
        const response = Response.json(
          { code: "INSTALLATION_REQUIRED" },
          {
            status: 503,
            headers: { "cache-control": "private, no-store" },
          },
        );
        applySecurityHeaders(response);
        return response;
      }
      throw redirect(303, "/setup");
    }
  }

  const secret = env.BETTER_AUTH_SECRET;
  const auth = createAuth(env.CONTROL_DB, secret, event.url.origin);
  event.locals.auth = auth;
  event.locals.session = await auth.api.getSession({ headers: event.request.headers });

  const response = await svelteKitHandler({ event, resolve, auth, building });
  applySecurityHeaders(response);
  if (requiresPrivateCaching(event.url.pathname, event.locals.session !== null)) {
    response.headers.set("cache-control", "private, no-store");
  }
  return response;
};
