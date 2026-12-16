<script lang="ts">
  import { useDashboard } from "#lib/state/dashboard.svelte.ts";
  import PublicHead from "#lib/components/status/public-head.svelte";
  import PublicResource from "#lib/components/status/public-resource.svelte";
  import PublicTime from "#lib/components/status/public-time.svelte";
  import MetricChart from "#lib/components/status/metric-chart.svelte";
  import StatusCapsules from "#lib/components/status/status-capsules.svelte";
  import { chartValue } from "#lib/public-chart.ts";

  let { data } = $props();
  useDashboard(() => data.workspace.slug, "public", "service");
  const timeline = $derived(data.service.timeline);
  const window = $derived({
    start: timeline[0]?.bucketStart ?? 0,
    count: timeline.length,
    step: 1_800_000,
  });
  const availability = $derived([
    { label: "Availability", values: timeline.map((point) => point.availabilityPermille) },
  ]);
  const latency = $derived([
    { label: "Response time", values: timeline.map((point) => point.latencyMs) },
  ]);
  let cursor = $state<number | null>(null);
</script>

<PublicHead seo={data.seo} />
<PublicResource {data}>
  <section class="timeline" aria-labelledby="timeline-title">
    <header>
      <h2 id="timeline-title">Availability history</h2>
      {#if data.service.lastTransitionAt !== null}
        <span>Last transition <PublicTime timestamp={data.service.lastTransitionAt} /></span>
      {/if}
    </header>
    <StatusCapsules
      bucketMinutes={30}
      buckets={timeline}
      label={data.service.name + " availability over 24 hours"}
    />
    <div class="scale">
      <span>24h ago</span><span>30 min intervals · UTC charts</span><span>Now</span>
    </div>
  </section>
  {#if !timeline.some((point) => point.latencyMs !== null)}
    <p>No response times recorded in the last 24 hours.</p>
  {/if}
  <section class="charts" aria-label="Service status summary">
    <MetricChart
      title="Availability"
      caption="Last 24 hours"
      series={availability}
      {window}
      bind:cursor
      unit="permille"
      ceiling={1000}
    >
      {#snippet current()}{chartValue(data.service.availability24hPermille, "permille")}{/snippet}
    </MetricChart>
    <MetricChart
      title="Response time"
      caption="Latest interval"
      series={latency}
      {window}
      bind:cursor
      unit="milliseconds"
      color="var(--chart-secondary)"
    >
      {#snippet current()}{chartValue(timeline.at(-1)?.latencyMs, "milliseconds")}{/snippet}
    </MetricChart>
  </section>
</PublicResource>

<style>
  .timeline {
    margin: 24px 0 16px;
    padding: 22px;
    background: var(--surface);
    border-radius: var(--radius-panel);
    border: 1px solid var(--border);
    box-shadow: var(--shadow-card);
  }
  header,
  .scale {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    font-size: var(--text-xs);
    color: var(--text-muted);
  }
  header {
    margin-bottom: 16px;
  }
  h2 {
    font-size: 17px;
    color: var(--text);
    margin: 0;
    font-weight: 600;
  }
  .scale {
    margin-top: 10px;
  }
  p {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
  .charts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  @media (max-width: 740px) {
    .charts {
      grid-template-columns: minmax(0, 1fr);
      gap: 12px;
    }
    .timeline {
      padding: 16px;
    }
  }
  @media (max-width: 360px) {
    .scale {
      font-size: 11px;
    }
  }
</style>
