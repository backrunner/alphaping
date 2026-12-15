<script lang="ts">
  import type { MachineDetail } from "@alphaping/db";
  import { Save } from "@lucide/svelte";
  import Button from "#lib/components/ui/button/button.svelte";
  import ConfirmAction from "#lib/components/ui/confirm-action.svelte";
  import { saveForm } from "#lib/components/ui/save-form.ts";
  import BillingFields from "./billing-fields.svelte";
  import BillingSummary from "./billing-summary.svelte";
  import TrafficUsage from "./traffic-usage.svelte";

  let {
    detail,
    result,
    active,
  }: { detail: MachineDetail; result: Record<string, unknown> | null; active: boolean } = $props();
</script>

<section>
  <header>
    <h2>Billing and traffic</h2>
    {#if detail.billing}<BillingSummary billing={detail.billing} />{/if}
  </header>
  {#key detail.billingRevision}
    {#if active && detail.billing?.trafficLimit && detail.billingRevision !== undefined}
      <TrafficUsage
        billing={detail.billing}
        revision={detail.billingRevision}
        endpoint={`/${detail.workspace.slug}/machines/${detail.machine.id}/traffic`}
      />
    {/if}
    <form method="POST" action="?/updateBilling" class="editor" use:saveForm>
      <input type="hidden" name="billingRevision" value={detail.billingRevision} />
      <BillingFields billing={detail.billing ?? null} />
      {#if result?.kind === "billing" && result.message}
        <p role="alert" data-action-result>{String(result.message)}</p>
      {:else if result?.kind === "billing" && result.saved}
        <p role="status" data-action-result>
          {result.cleared ? "Billing settings cleared." : "Billing settings saved."}
        </p>
      {/if}
      <footer>
        <span class="hint">
          For tracking only. Update the date after renewing with your provider.
        </span>
        <Button type="submit"><Save size={15} />Save billing</Button>
      </footer>
    </form>
    {#if detail.billing}
      <form class="clear" method="POST" action="?/updateBilling" use:saveForm>
        <input type="hidden" name="billingRevision" value={detail.billingRevision} />
        <input type="hidden" name="clearBilling" value="yes" />
        <ConfirmAction
          label="Clear billing"
          title={`Clear billing for ${detail.machine.name}?`}
          description="This removes the price, renewal details and traffic limit. Monitoring history is kept."
        />
      </form>
    {/if}
  {/key}
</section>

<style>
  section {
    max-width: 800px;
    padding: 20px;
    border: 1px solid var(--border);
    border-radius: var(--radius-panel);
    background: var(--surface);
  }
  header {
    display: grid;
    gap: var(--space-2);
    border-bottom: 1px solid var(--border);
    padding-bottom: var(--space-4);
  }
  h2 {
    font-size: 18px;
    margin: 0;
  }
  .editor {
    margin-top: var(--space-4);
  }
  p {
    margin: 0;
    color: var(--status-healthy);
  }
  p[role="alert"] {
    color: var(--status-down);
  }
  .clear {
    margin-top: var(--space-3);
  }
  @container (max-width:520px) {
    section {
      padding: 14px;
    }
  }
</style>
