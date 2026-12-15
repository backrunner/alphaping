<script lang="ts">
  import { ArrowDown, CircleAlert, Layers, Server, TriangleAlert } from "@lucide/svelte";
  import type { PublicStatusView } from "#lib/public-status-view.ts";
  import PublicEmpty from "./public-empty.svelte";
  import PublicRefresh from "./public-refresh.svelte";
  import PublicTime from "./public-time.svelte";
  import StatusOrbit from "./status-orbit.svelte";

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
    <StatusOrbit state={data.overallState} />
    <div class="hero-content">
      {@render snapshot()}
      {#if !data.stale && data.updatedAt !== null}
        <span class="freshness">Updated <PublicTime timestamp={data.updatedAt} /></span>
      {/if}
      <h1>{headings[data.overallState]}</h1>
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
  </header>
{/if}

<style>
  .status-header {
    position: relative;
    display: grid;
    align-items: center;
    min-height: 232px;
    padding: 36px 34% 36px 40px;
    border: 1px solid color-mix(in srgb, var(--accent) 11%, var(--border));
    border-radius: var(--radius-hero);
    background:
      radial-gradient(
        ellipse 36% 126% at 93% 106%,
        color-mix(in srgb, var(--palette-companion) 26%, transparent),
        transparent
      ),
      radial-gradient(
        ellipse 46% 148% at 82% 0%,
        color-mix(in srgb, var(--accent) 14%, transparent),
        transparent
      ),
      linear-gradient(110deg, var(--surface) 24%, var(--accent-soft));
    box-shadow: var(--shadow-panel);
  }
  .hero-content {
    position: relative;
    min-width: 0;
  }
  h1 {
    margin: 0;
    font-size: 42px;
    line-height: 1.15;
    font-weight: 610;
    text-wrap: balance;
  }
  p {
    margin: 12px 0 0;
    color: var(--text-muted);
    font-size: 15px;
    line-height: 1.6;
    text-wrap: pretty;
  }
  .freshness {
    display: none;
  }
  .snapshot {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--status-degraded);
    font-size: 13px;
    margin-bottom: 16px;
    text-wrap: balance;
  }
  .snapshot :global(svg) {
    flex: none;
  }
  .summary {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 24px;
    margin: 20px 0 -6px;
    font-variant-numeric: tabular-nums;
    font-size: var(--text-sm);
  }
  a {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: var(--control-size);
    color: var(--text);
    font-weight: 520;
    text-decoration: none;
    border-radius: var(--radius-control);
  }
  a :global(svg) {
    color: var(--text-muted);
  }
  a :global(svg:last-child) {
    margin-left: -4px;
  }
  .clear {
    padding-left: 24px;
    border-left: 1px solid var(--border-strong);
    color: var(--text-muted);
  }
  .alert,
  .alert :global(svg) {
    color: var(--status-down);
  }
  a:hover,
  a:hover :global(svg) {
    color: var(--accent);
  }
  @media (max-width: 1000px) {
    .status-header {
      padding: 32px 32% 32px 32px;
    }
    h1 {
      font-size: 36px;
    }
    .summary {
      column-gap: 16px;
    }
    .clear {
      padding-left: 16px;
    }
  }
  @media (max-width: 780px) {
    .status-header {
      padding: 28px 30% 28px 24px;
    }
    h1 {
      font-size: 32px;
    }
    p {
      font-size: 14px;
    }
    .clear {
      display: none;
    }
  }
  @media (max-width: 620px) {
    .status-header {
      padding: 24px;
      min-height: 0;
    }
    h1 {
      max-width: calc(100% - 52px);
    }
    .summary {
      margin: 14px 0 -4px;
      gap: 0 16px;
    }
  }
  @media (max-width: 560px) {
    .freshness {
      display: block;
      color: var(--text-muted);
      font-size: var(--text-xs);
      margin: 0 0 12px;
      font-variant-numeric: tabular-nums;
    }
    .status-header .snapshot {
      padding-right: 48px;
    }
    h1 {
      max-width: none;
      padding-right: 8px;
    }
    h1:first-child {
      padding-right: 46px;
    }
  }
  @media (max-width: 370px) {
    .status-header {
      padding: 20px 16px;
    }
    h1 {
      font-size: 28px;
    }
    .summary {
      gap: 0 12px;
    }
    a {
      gap: 6px;
    }
  }
</style>
