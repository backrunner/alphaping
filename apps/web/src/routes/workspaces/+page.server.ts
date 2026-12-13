import { env } from "cloudflare:workers";
import { error, fail, isHttpError, isRedirect, redirect } from "@sveltejs/kit";

import {
  canUserCreateWorkspace,
  createWorkspace,
  listUserWorkspacePage,
  restoreWorkspace,
} from "#lib/server/workspace-lifecycle.ts";

import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, url }) => {
  if (!locals.session) throw redirect(303, "/login?returnTo=%2Fworkspaces");
  if (!env.CONTROL_DB) throw error(503, "Cloudflare bindings are unavailable");
  const query = url.searchParams.get("q")?.trim().slice(0, 80) ?? "";
  const requested = url.searchParams.get("add");
  const add = requested === "machine" || requested === "service" ? requested : null;
  const [workspaces, canCreateWorkspace] = await Promise.all([
    listUserWorkspacePage(env.CONTROL_DB, locals.session.user.id, {
      query,
      page: Number(url.searchParams.get("page") ?? "1"),
    }),
    canUserCreateWorkspace(env.CONTROL_DB, locals.session.user.id),
  ]);
  const first = workspaces.workspaces[0];
  if (
    add &&
    !query &&
    workspaces.activeCount === 1 &&
    first?.role === "admin" &&
    first.deletedAt === null
  ) {
    throw redirect(303, `/${first.slug}/admin?type=${add}`);
  }
  return {
    email: locals.session.user.email,
    query,
    add,
    now: Date.now(),
    canCreateWorkspace,
    workspaces,
  };
};

export const actions: Actions = {
  create: async ({ request, locals }) => {
    if (!locals.session || !env.CONTROL_DB)
      return fail(401, { kind: "create", message: "Unauthorized" });
    const form = await request.formData();
    try {
      const workspace = await createWorkspace(env.CONTROL_DB, locals.session.user.id, {
        name: String(form.get("name") ?? ""),
        slug: String(form.get("slug") ?? ""),
        rawDays: Number(form.get("rawDays")),
        defaultSamplingIntervalSeconds: Number(form.get("defaultSamplingIntervalSeconds")),
        dashboardVisibility: String(form.get("dashboardVisibility")) as
          "private" | "authenticated" | "public",
      });
      const add = form.get("add");
      throw redirect(
        303,
        `/${workspace.slug}${add === "machine" || add === "service" ? `/admin?type=${add}` : ""}`,
      );
    } catch (cause) {
      if (isRedirect(cause)) throw cause;
      const message = isHttpError(cause) ? cause.body.message : "Workspace creation failed";
      return fail(isHttpError(cause) ? cause.status : 400, {
        kind: "create",
        message,
      });
    }
  },
  restore: async ({ request, locals }) => {
    if (!locals.session || !env.CONTROL_DB) return fail(401, { message: "Unauthorized" });
    const form = await request.formData();
    try {
      const restored = await restoreWorkspace(
        env.CONTROL_DB,
        String(form.get("workspaceId") ?? ""),
        locals.session.user.id,
      );
      throw redirect(303, `/${restored.slug}`);
    } catch (cause) {
      if (isRedirect(cause)) throw cause;
      const message = isHttpError(cause) ? cause.body.message : "Workspace restoration failed";
      return fail(isHttpError(cause) ? cause.status : 400, { kind: "restore", message });
    }
  },
  logout: async ({ request, locals }) => {
    if (locals.auth) await locals.auth.api.signOut({ headers: request.headers });
    throw redirect(303, "/login");
  },
};
