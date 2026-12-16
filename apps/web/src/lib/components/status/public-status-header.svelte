<script lang="ts">
  import {
    ArrowDown,
    CircleAlert,
    CircleCheck,
    CircleX,
    Clock3,
    Layers,
    Server,
    TriangleAlert,
    Wrench,
  } from "@lucide/svelte";
  import type { PublicStatusView } from "#lib/public-status-view.ts";
  import PublicEmpty from "./public-empty.svelte";
  import PublicRefresh from "./public-refresh.svelte";
  import PublicTime from "./public-time.svelte";

  let {
    data,
    activeCount,
    empty,
  }: {
    data: PublicStatusView & { stale: boolean; snapshotAt: number };
    activeCount: number;
    empty: boolean;
  } = $props();

  const headings = {
    healthy: "All systems operational",
    maintenance: "Scheduled maintenance",
    unknown: "Awaiting status data",
    degraded: "Some systems are degraded",
    down: "System disruption detected",
  };
  const machines = $derived(data.machines.length);
  const services = $derived(data.servicePagination.total);
  const icons = {
    healthy: CircleCheck,
    degraded: TriangleAlert,
    down: CircleX,
    unknown: Clock3,
    maintenance: Wrench,
  };
  const Icon = $derived(icons[data.overallState]);
  const labels = {
    healthy: "Healthy",
    degraded: "Degraded",
    down: "Fault",
    offline: "Offline",
    maintenance: "Maintenance",
    unknown: "Unknown",
  };
  const states = Object.keys(labels) as (keyof typeof labels)[];
  const distribution = $derived(
    states
      .map((state) => ({
        state,
        label: labels[state],
        count: data.statusCounts?.[state] ?? 0,
      }))
      .filter((item) => item.count),
  );
</script>

{#snippet snapshot()}
  {#if data.stale}
    <span class="snapshot" role="status">
      <TriangleAlert size={15} />
      <span>
        Live status is temporarily unavailable. Snapshot from <PublicTime
          timestamp={data.snapshotAt}
        />
      </span>
    </span>
  {/if}
{/snippet}

{#if empty}
  <PublicEmpty
    title="No public monitors yet"
    description={data.dashboard.appearance?.description ||
      "Machines and services will appear here once they’re published."}
  >
    {@render snapshot()}
    <PublicRefresh labeled />
  </PublicEmpty>
{:else}
  <header class="status-header">
    <div class="hero-content">
      {@render snapshot()}
      {#if !data.stale && data.updatedAt !== null}
        <span class="freshness">Updated <PublicTime timestamp={data.updatedAt} /></span>
      {/if}
      <h1>
        <span class={data.overallState}><Icon size={25} strokeWidth={2} /></span>{headings[
          data.overallState
        ]}
      </h1>
      {#if data.dashboard.appearance?.description}<p>
          {data.dashboard.appearance.description}
        </p>{/if}
      <div class="summary">
        {#if machines}
          <a href="#public-machines-title">
            <Server size={16} /><span>
              {machines}
              {machines === 1 ? "machine" : "machines"}
            </span><ArrowDown size={13} />
          </a>
        {/if}
        {#if services}
          <a href="#services-title">
            <Layers size={16} /><span>
              {services}
              {services === 1 ? "service" : "services"}
            </span><ArrowDown size={13} />
          </a>
        {/if}
        {#if activeCount}
          <a class="alert" href="#incidents-title">
            <CircleAlert size={16} /><span>
              {activeCount} active {activeCount === 1 ? "incident" : "incidents"}
            </span><ArrowDown size={13} />
          </a>
        {:else if services}
          <span class="clear">No active incidents</span>
        {/if}
      </div>
    </div>
    {#if distribution.length}
      <div class="distribution" role="group" aria-label="Current monitor states">
        <div class="bar" aria-hidden="true">
          {#each distribution as item}
            <span class={item.state} style:flex={item.count}></span>
          {/each}
        </div>
        <div class="legend">
          {#each distribution as item}
            <span class={item.state}><i></i><b>{item.count}</b>{item.label}</span>
          {/each}
        </div>
      </div>
    {/if}
  </header>
{/if}

<style>
  .healthy {
    --signal: var(--status-healthy);
  }
  .degraded {
    --signal: var(--status-degraded);
  }
  .down {
    --signal: var(--status-down);
  }
  .maintenance {
    --signal: var(--status-maintenance);
  }
  .unknown,
  .offline {
    --signal: var(--status-offline);
  }

  .status-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 32px;
    padding: 24px 28px;
    background: linear-gradient(
      115deg,
      var(--surface),
      color-mix(in srgb, var(--surface) 70%, transparent)
    );
    border: 1px solid color-mix(in srgb, var(--surface) 42%, var(--border));
    border-radius: var(--radius-panel);
    box-shadow: var(--shadow-panel);
  }
  .hero-content {
    min-width: 0;
  }
  h1,
  h1 span,
  .summary,
  a,
  .legend,
  .legend span,
  .snapshot {
    display: flex;
    align-items: center;
  }
  h1 {
    gap: 12px;
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.035em;
    font-weight: 620;
    line-height: 1.22;
    text-wrap: balance;
  }
  h1 span {
    color: var(--signal);
  }
  p {
    margin: 8px 0 0;
    max-width: 60ch;
    color: var(--text-muted);
    line-height: 1.55;
    overflow-wrap: anywhere;
  }
  .freshness {
    display: none;
  }
  .snapshot {
    gap: 8px;
    color: var(--status-degraded);
    font-size: 13px;
    margin-bottom: 12px;
  }
  .snapshot :global(svg) {
    flex: none;
  }
  .summary {
    flex-wrap: wrap;
    gap: 0 18px;
    margin: 8px 0 -6px;
    font-variant-numeric: tabular-nums;
    font-size: var(--text-sm);
    color: var(--text-muted);
  }
  a {
    gap: 7px;
    min-height: var(--control-size);
    color: inherit;
    text-decoration: none;
    font-weight: 520;
  }
  .alert {
    color: var(--status-down);
  }
  a:hover {
    color: var(--accent);
  }
  .clear {
    border-left: 1px solid var(--border);
    padding-left: 18px;
  }
  .distribution {
    flex: 0 0 32%;
    max-width: 328px;
  }
  .bar {
    display: flex;
    gap: 3px;
  }
  .bar span {
    min-width: 4px;
    height: 9px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--signal) 82%, var(--surface));
  }
  .legend {
    gap: 6px 16px;
    flex-wrap: wrap;
    font-size: var(--text-sm);
    margin-top: 10px;
  }
  .legend span {
    gap: 5px;
    color: var(--text-muted);
  }
  .legend i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--signal);
  }
  .legend b {
    color: var(--text);
    font-weight: 620;
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 900px) {
    h1 {
      font-size: 24px;
    }
    .status-header {
      gap: 18px;
      padding: 20px;
    }
    .legend {
      font-size: var(--text-xs);
      column-gap: 12px;
    }
    .clear {
      display: none;
    }
  }
  @media (max-width: 700px) {
    .status-header {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 14px;
      padding: 18px;
    }
    .distribution {
      max-width: none;
    }
    .legend {
      margin-top: 7px;
    }
    .summary {
      margin-top: 4px;
      gap: 0 12px;
    }
    h1 {
      gap: 9px;
      font-size: 22px;
    }
    h1 span :global(svg) {
      width: 22px;
    }
    .bar span {
      height: 6px;
    }
  }
  @media (max-width: 560px) {
    .freshness {
      display: block;
      font-size: var(--text-xs);
      color: var(--text-muted);
      margin-bottom: 8px;
    }
  }
</style>
