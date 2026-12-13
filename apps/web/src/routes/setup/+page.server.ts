import { env } from "cloudflare:workers";
import { fail, isHttpError, redirect } from "@sveltejs/kit";

import { allowSetupAttempt } from "#lib/server/auth-rate-limit.ts";
import { initializeInstallation } from "#lib/server/setup.ts";
import {
  inspectSetupEnvironment,
  unavailableSetupEnvironment,
} from "#lib/server/setup-environment.ts";

import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async () => {
  if (!env.CONTROL_DB)
    return {
      installed: false,
      environment: unavailableSetupEnvironment(),
    };
  const installation = await env.CONTROL_DB.prepare(
    "SELECT 1 AS installed FROM installations WHERE state = 'complete' LIMIT 1",
  )
    .first<{ installed: number }>()
    .catch(() => null);
  const installed = Boolean(installation);
  return {
    installed,
    environment: installed ? null : await inspectSetupEnvironment(env),
  };
};

export const actions: Actions = {
  default: async ({ request, setHeaders }) => {
    if (!env.CONTROL_DB)
      return fail(503, {
        message: "Cloudflare bindings are unavailable",
        step: 1,
      });
    const installation = await env.CONTROL_DB.prepare(
      "SELECT 1 AS installed FROM installations WHERE state = 'complete' LIMIT 1",
    )
      .first<{ installed: number }>()
      .catch(() => null);
    if (installation) {
      return fail(409, {
        message: "AlphaPing is already initialized",
        installed: true,
        step: 5,
      });
    }
    if (!(await allowSetupAttempt(env.AUTH_EDGE_RATE_LIMITER, request.headers))) {
      setHeaders({ "retry-after": "60" });
      return fail(429, {
        message: "Too many initialization attempts. Try again later.",
        step: 2,
      });
    }
    const environment = await inspectSetupEnvironment(env);
    if (!environment.ready) {
      return fail(503, {
        message: "Resolve the environment checks before initialization",
        step: 1,
      });
    }
    const form = await request.formData();
    const rawDays = Number(form.get("rawDays"));
    try {
      await initializeInstallation(env.CONTROL_DB, env.SETUP_TOKEN, {
        token: String(form.get("token") ?? ""),
        name: String(form.get("name") ?? "").trim(),
        email: String(form.get("email") ?? "").trim(),
        password: String(form.get("password") ?? ""),
        workspaceName: String(form.get("workspaceName") ?? "").trim(),
        workspaceSlug: String(form.get("workspaceSlug") ?? "").trim(),
        rawDays,
        defaultSamplingIntervalSeconds: Number(form.get("defaultSamplingIntervalSeconds")),
        dashboardVisibility: String(form.get("dashboardVisibility")) as
          "private" | "authenticated" | "public",
      });
    } catch (cause) {
      if (isHttpError(cause)) {
        return fail(cause.status, {
          message: cause.body.message,
          installed: cause.status === 409,
          step:
            cause.status === 403
              ? 2
              : "step" in cause.body && (cause.body.step === 3 || cause.body.step === 4)
                ? cause.body.step
                : 5,
        });
      }
      return fail(500, { message: "Initialization failed", step: 5 });
    }
    throw redirect(303, "/setup");
  },
};
