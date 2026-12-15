import { BillingValidationError, emptyBilling, normalizeBilling } from "@alphaping/contracts";
import { error } from "@sveltejs/kit";
import {
  finalResourceCapabilityCondition,
  loadMonitoringAccess,
  requireResourceCapability,
} from "./monitoring-access.js";
import { prepareAuditStatement } from "./workspace-admin.js";

export function parseBillingForm(form: FormData) {
  try {
    const fields = Object.keys(emptyBilling).filter((key) => form.has(key));
    return normalizeBilling(Object.fromEntries(fields.map((key) => [key, form.get(key)])));
  } catch (cause) {
    if (cause instanceof BillingValidationError) throw error(400, cause.message);
    throw cause;
  }
}

export async function updateMachineBilling(
  db: D1Database,
  workspaceSlug: string,
  userId: string,
  machineId: string,
  form: FormData,
) {
  const access = await loadMonitoringAccess(db, workspaceSlug, userId);
  requireResourceCapability(access, "machine", machineId, "manage");
  const existing = await db
    .prepare(
      `SELECT billing_json, billing_revision FROM machines
     WHERE id = ? AND workspace_id = ? AND deleted_at IS NULL`,
    )
    .bind(machineId, access.workspaceId)
    .first<{ billing_json: string | null; billing_revision: number }>();
  if (!existing) throw error(404, "Resource not found");
  const conflict = "Billing settings changed. Reload this page before saving again.";
  if (form.get("billingRevision") !== String(existing.billing_revision)) throw error(409, conflict);
  const clear = form.get("clearBilling") === "yes";
  const billing = clear ? null : parseBillingForm(form);
  if (!clear && !billing)
    throw error(
      400,
      existing.billing_json
        ? "Use Clear billing to remove all settings."
        : "Enter a price, billing cycle, renewal date or traffic limit.",
    );
  const authorization = finalResourceCapabilityCondition(
    access,
    userId,
    "machine",
    "machines.workspace_id",
    "machines.id",
    "manage",
  );
  const now = Date.now();
  const audit = await prepareAuditStatement(db, {
    workspaceId: access.workspaceId,
    actorUserId: userId,
    resourceType: "machine",
    resourceId: machineId,
    action: "machine.billing.update",
    now,
    before: existing.billing_json ? JSON.parse(existing.billing_json) : null,
    after: billing,
    onlyIfPreviousStatementChanged: true,
  });
  const [result] = await db.batch([
    db
      .prepare(
        `UPDATE machines SET billing_json = ?, billing_revision = billing_revision + 1, updated_at = ?
       WHERE id = ? AND workspace_id = ? AND deleted_at IS NULL
         AND billing_revision = ? AND ${authorization.sql}`,
      )
      .bind(
        billing ? JSON.stringify(billing) : null,
        now,
        machineId,
        access.workspaceId,
        existing.billing_revision,
        ...authorization.binds,
      ),
    audit,
  ]);
  if (result?.meta.changes !== 1) throw error(409, conflict);
  return { cleared: clear };
}
