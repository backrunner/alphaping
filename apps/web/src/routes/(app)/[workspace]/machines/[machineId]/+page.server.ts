import { env } from "cloudflare:workers";
import { loadMachineDetail, MachineNotFoundError } from "@alphaping/db";
import { error, fail, isHttpError, redirect } from "@sveltejs/kit";

import { queueAgentCommand } from "#lib/server/agent-commands.ts";
import { updateMachineBilling } from "#lib/server/machine-billing.ts";
import { installerChecksums } from "#lib/server/installers.ts";
import {
  listMachineEnrollmentTokens,
  regenerateMachineEnrollmentToken,
  revokeMachineEnrollmentToken,
  softDeleteResource,
  updateMachineConfiguration,
} from "#lib/server/resources.ts";
import { parseLocalDateTimeInput } from "#lib/utils/format.ts";

import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, params, url }) => {
  if (!locals.session) throw redirect(303, "/login");
  if (!env.CONTROL_DB) throw error(503, "Cloudflare bindings are unavailable");
  try {
    const detail = await loadMachineDetail(
      env.CONTROL_DB,
      env.TELEMETRY_DB,
      params.workspace,
      locals.session.user.id,
      params.machineId,
    );
    const canAdministerAgent = detail.workspace.role === "admin";
    const [enrollmentTokens, checksums] = canAdministerAgent
      ? await Promise.all([
          listMachineEnrollmentTokens(
            env.CONTROL_DB,
            params.workspace,
            locals.session.user.id,
            params.machineId,
          ),
          installerChecksums(),
        ])
      : [[], { unix: "", windows: "" }];
    return {
      ...detail,
      canAdministerAgent,
      enrollmentTokens,
      installerChecksums: checksums,
      ingestOrigin: env.INGEST_ORIGIN,
      installOrigin: url.origin,
      requestedTab: url.searchParams.get("tab"),
    };
  } catch (cause) {
    if (cause instanceof MachineNotFoundError) throw error(404, "Machine not found");
    throw cause;
  }
};

async function commandAction(
  event: Parameters<Actions[string]>[0],
  type: "check_update" | "install_version" | "redetect_runtimes",
) {
  if (!event.locals.session || !env.CONTROL_DB) {
    return fail(401, { command: type, message: "Unauthorized" });
  }
  const form = await event.request.formData();
  try {
    await queueAgentCommand(
      env.CONTROL_DB,
      event.params.workspace,
      event.locals.session.user.id,
      event.params.machineId,
      {
        type,
        version: String(form.get("version") ?? ""),
        bypassRollout: form.get("bypassRollout") === "on",
      },
    );
  } catch (cause) {
    const message = isHttpError(cause) ? cause.body.message : "Agent command failed";
    return fail(isHttpError(cause) ? cause.status : 400, { command: type, message });
  }
  throw redirect(303, `/${event.params.workspace}/machines/${event.params.machineId}?tab=config`);
}

export const actions: Actions = {
  updateBilling: async ({ request, locals, params }) => {
    if (!locals.session || !env.CONTROL_DB)
      return fail(401, { kind: "billing", message: "Unauthorized" });
    try {
      const result = await updateMachineBilling(
        env.CONTROL_DB,
        params.workspace,
        locals.session.user.id,
        params.machineId,
        await request.formData(),
      );
      return { kind: "billing", saved: true, ...result };
    } catch (cause) {
      const message = isHttpError(cause)
        ? cause.body.message
        : "Could not save billing settings. Try again.";
      return fail(isHttpError(cause) ? cause.status : 500, { kind: "billing", message });
    }
  },
  delete: async ({ locals, params }) => {
    if (!locals.session || !env.CONTROL_DB) {
      return fail(401, { kind: "delete", message: "Unauthorized" });
    }
    try {
      await softDeleteResource(
        env.CONTROL_DB,
        params.workspace,
        locals.session.user.id,
        "machine",
        params.machineId,
      );
    } catch (cause) {
      const message = isHttpError(cause) ? cause.body.message : "Machine deletion failed";
      return fail(isHttpError(cause) ? cause.status : 400, { kind: "delete", message });
    }
    throw redirect(303, `/${params.workspace}/machines`);
  },
  regenerateEnrollment: async ({ locals, params }) => {
    if (!locals.session || !env.CONTROL_DB)
      return fail(401, { kind: "enrollment", message: "Unauthorized" });
    try {
      const enrollment = await regenerateMachineEnrollmentToken(
        env.CONTROL_DB,
        params.workspace,
        locals.session.user.id,
        env.ENROLLMENT_TOKEN_PEPPER,
        params.machineId,
      );
      return { kind: "enrollment", enrollment };
    } catch (cause) {
      const message = isHttpError(cause)
        ? cause.body.message
        : "Enrollment token generation failed";
      return fail(isHttpError(cause) ? cause.status : 400, { kind: "enrollment", message });
    }
  },
  revokeEnrollment: async ({ request, locals, params }) => {
    if (!locals.session || !env.CONTROL_DB)
      return fail(401, { kind: "enrollment", message: "Unauthorized" });
    const form = await request.formData();
    try {
      await revokeMachineEnrollmentToken(
        env.CONTROL_DB,
        params.workspace,
        locals.session.user.id,
        params.machineId,
        String(form.get("tokenId") ?? ""),
      );
      return { kind: "enrollment", revoked: true };
    } catch (cause) {
      const message = isHttpError(cause)
        ? cause.body.message
        : "Enrollment token revocation failed";
      return fail(isHttpError(cause) ? cause.status : 400, { kind: "enrollment", message });
    }
  },
  updateConfig: async ({ request, locals, params }) => {
    if (!locals.session || !env.CONTROL_DB)
      return fail(401, { kind: "machineConfig", message: "Unauthorized" });
    const form = await request.formData();
    try {
      const maintenanceValue = String(form.get("maintenanceUntil") ?? "").trim();
      const timezoneOffsetMinutes = Number(form.get("timezoneOffsetMinutes"));
      let maintenanceUntil: number | null = null;
      if (maintenanceValue) {
        if (!Number.isInteger(timezoneOffsetMinutes) || Math.abs(timezoneOffsetMinutes) > 840) {
          throw error(400, "Timezone offset is invalid");
        }
        const parsed = parseLocalDateTimeInput(maintenanceValue, timezoneOffsetMinutes);
        if (parsed === null || !Number.isFinite(parsed)) {
          throw error(400, "Maintenance end time is invalid");
        }
        maintenanceUntil = parsed;
      }
      const updated = await updateMachineConfiguration(
        env.CONTROL_DB,
        params.workspace,
        locals.session.user.id,
        params.machineId,
        {
          name: String(form.get("name") ?? ""),
          expectedHost: String(form.get("expectedHost") ?? ""),
          description: String(form.get("description") ?? ""),
          labels: String(form.get("labels") ?? ""),
          samplingIntervalSeconds: Number(form.get("samplingIntervalSeconds")),
          reportIntervalSeconds: Number(form.get("reportIntervalSeconds")),
          offlineAfterSeconds: Number(form.get("offlineAfterSeconds")),
          containersEnabled: form.get("containersEnabled") === "on",
          maintenanceUntil,
        },
      );
      return { kind: "machineConfig", saved: true, revision: updated.revision };
    } catch (cause) {
      const message = isHttpError(cause) ? cause.body.message : "Machine configuration failed";
      return fail(isHttpError(cause) ? cause.status : 400, { kind: "machineConfig", message });
    }
  },
  checkUpdate: (event) => commandAction(event, "check_update"),
  installVersion: (event) => commandAction(event, "install_version"),
  redetectRuntimes: (event) => commandAction(event, "redetect_runtimes"),
};
