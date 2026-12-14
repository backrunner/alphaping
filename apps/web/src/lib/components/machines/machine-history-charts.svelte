<script lang="ts">
  import type { MachineHistoryPoint } from "@alphaping/db";

  import { compactPoints, HISTORY_COLUMNS, type ChartPoint } from "#lib/state/machine-history.ts";
  import { formatBytes, formatPercent } from "#lib/utils/format.ts";

  import type { MachineMetric } from "#lib/components/machines/history-panel.svelte";

  let {
    points,
    rangeLabel,
    from,
    to,
    activeMetric = null,
  }: {
    points: readonly MachineHistoryPoint[];
    rangeLabel: string;
    from: number;
    to: number;
    activeMetric?: MachineMetric | null;
  } = $props();

  const chartPoints = $derived(compactPoints(points, from, to));
  const usesThroughput = $derived(points.some((point) => point.networkRxBps !== null));
  const maximumMemory = $derived(Math.max(1, ...points.map((point) => point.memoryAverageBytes)));
  const maximumStorage = $derived(Math.max(1, ...points.map((point) => point.storageMaxBytes)));
  const maximumNetwork = $derived(Math.max(1, ...chartPoints.map(networkValue)));

  const hasSteal = $derived(points.some((point) => point.cpuStealPermille !== null));
  const hasBalloon = $derived(points.some((point) => point.balloonBytes !== null));
  const peakSteal = $derived(
    Math.max(0, ...chartPoints.map((point) => point.cpuStealPermille ?? 0)),
  );
  const peakBalloon = $derived(Math.max(0, ...chartPoints.map((point) => point.balloonBytes ?? 0)));

  function networkValue(point: ChartPoint): number {
    return usesThroughput
      ? (point.networkRxBps ?? 0) + (point.networkTxBps ?? 0)
      : point.networkRxBytes + point.networkTxBytes;
  }

  function formatBucket(timestamp: number) {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(timestamp);
  }
</script>

<div class="charts" style:--columns={HISTORY_COLUMNS}>
  <section class:active={activeMetric === "cpu"}>
    <header><strong>CPU average</strong><span>{rangeLabel}</span></header>
    <div class="bars" aria-hidden="true">
      {#each chartPoints as point (point.bucketStart)}
        <i
          style:grid-column={point.column}
          style={`--bar-height: ${Math.max(3, Math.min(100, point.cpuAveragePermille / 10))}%`}
        ></i>
      {/each}
    </div>
  </section>
  <section class:active={activeMetric === "memory"}>
    <header><strong>Memory</strong><span>{formatBytes(maximumMemory)} peak</span></header>
    <div class="bars bars--memory" aria-hidden="true">
      {#each chartPoints as point (point.bucketStart)}
        <i
          style:grid-column={point.column}
          style={`--bar-height: ${Math.max(3, (point.memoryAverageBytes / maximumMemory) * 100)}%`}
        ></i>
      {/each}
    </div>
  </section>
  <section class:active={activeMetric === "storage"}>
    <header><strong>Storage</strong><span>{formatBytes(maximumStorage)} peak</span></header>
    <div class="bars bars--storage" aria-hidden="true">
      {#each chartPoints as point (point.bucketStart)}
        <i
          style:grid-column={point.column}
          style={`--bar-height: ${Math.max(3, (point.storageMaxBytes / maximumStorage) * 100)}%`}
        ></i>
      {/each}
    </div>
  </section>
  <section class:active={activeMetric === "network"}>
    <header>
      <strong>{usesThroughput ? "Network throughput" : "Network volume"}</strong><span>
        download + upload
      </span>
    </header>
    <div class="bars bars--network" aria-hidden="true">
      {#each chartPoints as point (point.bucketStart)}
        <i
          style:grid-column={point.column}
          style={`--bar-height: ${Math.max(3, (networkValue(point) / maximumNetwork) * 100)}%`}
        ></i>
      {/each}
    </div>
  </section>
  {#if hasSteal}
    <section class="pressure" class:active={activeMetric === "cpu"}>
      <header>
        <strong>Average CPU steal</strong><span>{formatPercent(peakSteal)} peak</span>
      </header>
      <div class="bars" aria-hidden="true">
        {#each chartPoints as point (point.bucketStart)}
          {@const value = point.cpuStealPermille}
          <i
            style:grid-column={point.column}
            title={`${formatBucket(point.bucketStart)}, ${value === null ? "No data" : formatPercent(value)}`}
            style={`--bar-height: ${value ? Math.max(2, (value / Math.max(peakSteal, 100)) * 100) : 0}%`}
          ></i>
        {/each}
      </div>
    </section>
  {/if}
  {#if hasBalloon}
    <section class="pressure" class:active={activeMetric === "memory"}>
      <header>
        <strong>Balloon memory</strong><span>{formatBytes(peakBalloon)} peak</span>
      </header>
      <div class="bars bars--memory" aria-hidden="true">
        {#each chartPoints as point (point.bucketStart)}
          {@const value = point.balloonBytes}
          <i
            style:grid-column={point.column}
            title={`${formatBucket(point.bucketStart)}, ${value === null ? "No data" : formatBytes(value)}`}
            style={`--bar-height: ${value ? Math.max(2, (value / Math.max(1, peakBalloon)) * 100) : 0}%`}
          ></i>
        {/each}
      </div>
    </section>
  {/if}
</div>

<div class="axis" aria-hidden="true">
  <span>{formatBucket(from)}</span><span>{formatBucket(to)}</span>
</div>

<div class="sr-only">
  <table>
    <caption>Machine history values</caption>
    <thead>
      <tr>
        <th>Time</th><th>CPU</th><th>Memory</th><th>Storage</th><th>Network</th>{#if hasSteal}<th>
            CPU steal
          </th>{/if}{#if hasBalloon}<th>Balloon memory</th>{/if}
      </tr>
    </thead>
    <tbody>
      {#each points as point, index (index)}
        <tr>
          <td>{formatBucket(point.bucketStart)}</td>
          <td>{(point.cpuAveragePermille / 10).toFixed(1)}%</td>
          <td>{formatBytes(point.memoryAverageBytes)}</td>
          <td>{formatBytes(point.storageMaxBytes)}</td>
          <td>{formatBytes(networkValue(point))}{usesThroughput ? "/s" : ""}</td>
          {#if hasSteal}<td>
              {point.cpuStealPermille === null ? "—" : formatPercent(point.cpuStealPermille)}
            </td>{/if}
          {#if hasBalloon}<td>
              {point.balloonBytes === null ? "—" : formatBytes(point.balloonBytes)}
            </td>{/if}
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .charts {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-4);
  }

  section {
    min-width: 0;
    padding: var(--space-2);
    border: 1px solid transparent;
    border-radius: var(--radius-control);
  }

  @container (min-width: 761px) {
    .pressure {
      grid-column: span 2;
    }
  }

  section.active {
    border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
    background: color-mix(in srgb, var(--accent) 5%, var(--surface));
  }

  header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
    margin-bottom: var(--space-2);
  }

  strong {
    font-size: var(--text-xs);
    font-weight: 600;
  }

  header span {
    overflow: hidden;
    color: var(--text-faint);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .bars {
    display: grid;
    grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
    grid-template-rows: 1fr;
    height: 88px;
    align-items: flex-end;
    gap: 1px;
    border-bottom: 1px solid var(--border-strong);
  }

  .bars i {
    min-width: 1px;
    height: var(--bar-height);
    grid-row: 1;
    border-radius: 2px 2px 0 0;
    background: var(--accent);
    opacity: 0.85;
  }

  .bars--memory i {
    background: var(--status-maintenance);
  }

  .bars--network i {
    background: var(--status-healthy);
  }

  .bars--storage i {
    background: var(--status-degraded);
  }

  .axis {
    display: flex;
    justify-content: space-between;
    gap: var(--space-2);
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    clip-path: inset(50%);
  }

  @container (max-width: 760px) {
    .charts {
      grid-template-columns: 1fr;
    }
  }
</style>
