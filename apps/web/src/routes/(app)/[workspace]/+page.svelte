<script lang="ts">
  import { dashboardSummary } from "#lib/state/dashboard-live.ts";
  import LiveLabel from "#lib/components/dashboard/live-label.svelte";
  import { useDashboard } from "#lib/state/dashboard.svelte.ts";
  import { registerTools, snapshot } from "#lib/webmcp/registry.ts";
  import { overview } from "#lib/webmcp/snapshots.ts";
  import { Boxes, Plus } from "@lucide/svelte";

  import Metric from "#lib/components/dashboard/metric.svelte";
  import MachineCard from "#lib/components/machines/machine-card.svelte";
  import ServiceRow from "#lib/components/services/service-row.svelte";
  import Button from "#lib/components/ui/button/button.svelte";
  import EmptyState from "#lib/components/ui/empty-state/empty-state.svelte";
  import { formatBytes, formatRate } from "#lib/utils/format.ts";

  let { data } = $props();
  const live = useDashboard(() => data.workspace.slug, "member");
  const summary = $derived(dashboardSummary(data, live.read));

  $effect(() =>
    registerTools([
      snapshot("alphaping_overview", "Read the dashboard summary for accessible resources.", () =>
        overview(data),
      ),
    ]),
  );
</script>

<svelte:head><title>{data.workspace.name} · AlphaPing</title></svelte:head>

<main class="content">
  <header class="page-header">
    <div>
      <h1>Overview <LiveLabel active={live.live} /></h1>
      <p>
        {summary.machines >= 500
          ? "Machine metrics cover the first 500 machines by name. Open Machines to search all."
          : "Machine health, service status and recent activity"}
      </p>
    </div>
    {#if data.workspace.role === "admin" && (summary.machines || summary.services)}
      <Button onclick={() => (window.location.href = `/${data.workspace.slug}/admin`)}>
        <Plus size={14} />Add monitor
      </Button>
    {/if}
  </header>

  {#if summary.machines || summary.services}<section
      class="summary"
      aria-label="Monitoring summary"
    >
      {#if summary.machines}<Metric
          label="Machines"
          value={summary.machines}
          href={`/${data.workspace.slug}/machines`}
        />
        <Metric
          label="Online"
          value={summary.online}
          tone="healthy"
          href={`/${data.workspace.slug}/machines?status=online`}
        />
        <Metric
          label="Impaired"
          value={summary.impaired}
          tone={summary.impaired > 0 ? "danger" : "default"}
          href={`/${data.workspace.slug}/machines?status=impaired`}
        />
        <Metric
          label="Offline"
          value={summary.offline}
          tone={summary.offline > 0 ? "danger" : "default"}
          href={`/${data.workspace.slug}/machines?status=offline`}
        />
        <Metric
          label="Download"
          value={formatRate(summary.networkRxBps)}
          detail={formatBytes(summary.networkRxTotal)}
          href={`/${data.workspace.slug}/machines?sort=download`}
        />
        <Metric
          label="Upload"
          value={formatRate(summary.networkTxBps)}
          detail={formatBytes(summary.networkTxTotal)}
          href={`/${data.workspace.slug}/machines?sort=upload`}
        />
      {/if}{#if summary.services > 0}
        <Metric
          label="Service faults"
          value={summary.servicesDown}
          tone={summary.servicesDown > 0 ? "danger" : "default"}
          href={`/${data.workspace.slug}/services?status=down`}
        />
      {/if}
      <Metric
        label="Active incidents"
        value={summary.activeIncidents}
        tone={summary.activeIncidents > 0 ? "danger" : "default"}
        href={`/${data.workspace.slug}/incidents?state=active`}
      />
    </section>{/if}

  {#if summary.machines > 0}
    <section class="section">
      <header class="section__header">
        <div>
          <h2>Machines</h2>
          <span>Showing {data.machines.length} of {summary.machines}</span>
        </div>
        <a href={`/${data.workspace.slug}/machines`}>View all</a>
      </header>
      <div class="machine-grid">
        {#each data.machines as machine (machine.id)}
          <MachineCard {machine} workspaceSlug={data.workspace.slug} />
        {/each}
      </div>
    </section>
  {/if}

  {#if summary.services > 0}
    <section class="section">
      <header class="section__header">
        <div>
          <h2>Services</h2>
          <span>
            Showing {data.services.length} of {summary.services} over the last 150 minutes
          </span>
        </div>
        <a href={`/${data.workspace.slug}/services`}>Open status view</a>
      </header>
      <div>
        {#each data.services as service (service.id)}
          <ServiceRow {service} workspaceSlug={data.workspace.slug} />
        {/each}
      </div>
    </section>
  {/if}

  {#if summary.machines === 0 && summary.services === 0}
    <EmptyState
      icon={Boxes}
      title={data.workspace.role === "admin" ? "No monitors configured" : "No monitors available"}
      description={data.workspace.role === "admin"
        ? "Create a machine or service monitor to begin collecting status."
        : "Your account does not currently have access to a machine or service."}
    >
      {#if data.workspace.role === "admin"}
        <Button onclick={() => (window.location.href = `/${data.workspace.slug}/admin`)}>
          <Plus size={14} />Add first monitor
        </Button>
      {/if}
    </EmptyState>
  {/if}
</main>

<style>
  .content {
    width: min(100% - 48px, var(--content-wide));
    margin: 0 auto;
    padding: var(--space-6) 0 var(--space-8);
  }

  .page-header,
  .section__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
  }

  .page-header {
    padding-bottom: var(--space-4);
    border-bottom: 0;
  }

  h1,
  h2,
  p {
    margin: 0;
  }

  h1 {
    font-size: var(--text-xl);
    font-weight: 600;
    line-height: var(--leading-xl);
  }

  .page-header p {
    margin-top: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .summary {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
    margin: 6px 0 28px;
  }
  .summary :global(.metric) {
    min-width: 0;
    padding: 16px 18px;
    border: 1px solid var(--border);
    border-radius: var(--radius-card);
    background: var(--surface);
    box-shadow: var(--shadow-card);
  }
  .section {
    margin-top: var(--space-6);
  }

  .section__header {
    margin-bottom: var(--space-3);
  }

  .section__header div {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
  }

  .section__header h2 {
    font-size: 20px;
    font-weight: 600;
  }

  .section__header span {
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  .section__header a {
    color: var(--accent);
    font-size: var(--text-sm);
    text-decoration: none;
  }

  .section__header a:hover {
    text-decoration: underline;
  }

  .machine-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
    gap: var(--space-4);
  }

  @container (max-width: 768px) {
    .content {
      width: min(100% - 32px, var(--content-wide));
    }
  }
  @container (max-width: 560px) {
    .content {
      width: min(100% - 32px, var(--content-wide));
      padding-top: 16px;
    }
    .page-header,
    .section__header,
    .section__header div {
      flex-wrap: wrap;
    }
    .summary {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
    .summary :global(.metric) {
      padding: 14px;
    }
  }
</style>
