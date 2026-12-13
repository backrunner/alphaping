import type { Handle } from "@sveltejs/kit/hooks";
import { resolveLocaleCodeFromPath } from "svedocs/theme/headless";
import config from "virtual:svedocs/config";

const SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ["x-content-type-options", "nosniff"],
  ["x-frame-options", "DENY"],
  ["referrer-policy", "strict-origin-when-cross-origin"],
  ["permissions-policy", "camera=(), geolocation=(), microphone=()"],
  ["cross-origin-opener-policy", "same-origin"],
];

function withSecurityHeaders(response: Response): Response {
  const missing = SECURITY_HEADERS.filter(([name]) => !response.headers.has(name));
  if (missing.length === 0) return response;
  try {
    for (const [name, value] of missing) {
      response.headers.set(name, value);
    }
    return response;
  } catch {
    const headers = new Headers(response.headers);
    for (const [name, value] of missing) {
      headers.set(name, value);
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
}

export const handle: Handle = async ({ event, resolve }) => {
  const localeCode = resolveLocaleCodeFromPath(event.url.pathname, config);
  const locale = config.i18n.locales.find((item) => item.code === localeCode);
  const response = await resolve(event, {
    transformPageChunk: ({ html }) =>
      html
        .replace("%alphaping.lang%", locale?.hreflang ?? localeCode)
        .replace("%alphaping.dir%", locale?.dir ?? "ltr"),
  });
  return withSecurityHeaders(response);
};
