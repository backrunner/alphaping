<script lang="ts">
  import { navigating, page } from "$app/state";
  import { ArrowDown, ArrowUp } from "@lucide/svelte";
  import type { PublicMachineHistory, PublicStatusMachine } from "@alphaping/db";
  import { machineSeries, chartValue } from "#lib/public-chart.ts";
  import { formatRate } from "#lib/utils/format.ts";
  import MetricChart from "./metric-chart.svelte";
  import PublicRefresh from "./public-refresh.svelte";

  let { machine, history }: { machine: PublicStatusMachine; history: PublicMachineHistory } =
    $props();
  let cursor = $state<number | null>(null);
  const series = $derived(machineSeries(history));
  const period = $derived(history.step === 300_000 ? "5 min" : "1 hour");
  const loading = $derived(
    navigating.to?.url.pathname === page.url.pathname &&
      navigating.to.url.searchParams.get("range") !== page.url.searchParams.get("range"),
  );
</script>

<section aria-label="Published machine metrics" aria-busy={loading}>
  <header>
    <div>
      <h2>Resource usage</h2>
      <span role="status">
        {loading ? "Loading history…" : `Latest readings and history · UTC`}
      </span>
    </div>
    <nav aria-label="History range" data-sveltekit-preload-data="off">
      {#each ["1h", "6h", "24h", "7d", "30d"] as range}
        <a
          data-sveltekit-noscroll
          href={page.url.pathname + (range === "6h" ? "" : "?range=" + range)}
          aria-current={history.range === range ? "true" : undefined}
        >
          {range}
        </a>
      {/each}
    </nav>
  </header>
  {#if machine.observedAt === null}<div class="notice">Awaiting first report</div>{/if}
  {#if !history.points}
    <div class="notice" role="alert">
      History is temporarily unavailable. <PublicRefresh labeled />
    </div>
  {:else if !history.points.length}
    <div class="notice" role="status">
      No completed intervals in this period. Try a longer range or check back after the next report.
    </div>
  {/if}

  <div class="charts">
    <MetricChart
      title="CPU"
      series={series.cpu}
      window={history}
      bind:cursor
      unit="permille"
      ceiling={1000}
      caption={period + " average"}
    >
      {#snippet current()}{chartValue(machine.cpuPermille, "permille")}{/snippet}
    </MetricChart>
    <MetricChart
      title="Memory"
      series={series.memory}
      window={history}
      bind:cursor
      unit="bytes"
      color="var(--chart-secondary)"
      ceiling={machine.memoryTotalBytes ?? 0}
      caption={period + " average"}
    >
      {#snippet current()}{chartValue(machine.memoryUsedBytes, "bytes")}<small>
          of {chartValue(machine.memoryTotalBytes, "bytes")}
        </small>{/snippet}
    </MetricChart>
    <MetricChart
      title="Storage"
      series={series.storage}
      window={history}
      bind:cursor
      unit="bytes"
      color="var(--chart-tertiary)"
      ceiling={machine.storageTotalBytes ?? 0}
      caption={period + " peak"}
    >
      {#snippet current()}{chartValue(machine.storageUsedBytes, "bytes")}<small>
          of {chartValue(machine.storageTotalBytes, "bytes")}
        </small>{/snippet}
    </MetricChart>
    <MetricChart
      title="Network"
      series={series.network}
      trafficRange={history.range}
      window={history}
      bind:cursor
      unit="bytes"
      caption={"Traffic per " + period}
    >
      {#snippet current()}
        <span>
          <ArrowDown role="img" aria-label="Download" size={17} />{machine.networkRxBps === null
            ? "—"
            : formatRate(machine.networkRxBps)}
        </span>
        <span>
          <ArrowUp role="img" aria-label="Upload" size={17} />{machine.networkTxBps === null
            ? "—"
            : formatRate(machine.networkTxBps)}
        </span>
      {/snippet}
    </MetricChart>
  </div>
</section>

<style>
  section {
    margin-top: 24px;
  }
  header {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    margin-bottom: 14px;
  }
  h2 {
    font-size: 17px;
    margin: 0 0 3px;
    font-weight: 600;
  }
  header span {
    font-size: var(--text-xs);
    color: var(--text-muted);
  }
  nav {
    display: flex;
    padding: 3px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--surface);
  }
  a {
    display: grid;
    place-items: center;
    min-height: 30px;
    min-width: 47px;
    font-size: var(--text-sm);
    font-weight: 530;
    border-radius: 7px;
    color: var(--text-muted);
    text-decoration: none;
  }
  a:hover {
    background: var(--surface-subtle);
  }
  a[aria-current] {
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 620;
  }
  .charts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  .notice {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: 14px;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
  [aria-busy="true"] .charts {
    opacity: 0.65;
  }
  @media (max-width: 740px) {
    .charts {
      grid-template-columns: minmax(0, 1fr);
      gap: 12px;
    }
  }
  @media (max-width: 560px) {
    nav {
      width: 100%;
    }
    a {
      flex: 1;
    }
    section {
      margin-top: 18px;
    }
  }
</style>
