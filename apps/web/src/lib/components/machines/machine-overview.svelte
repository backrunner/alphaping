<script lang="ts">
  import HostPressure from "#lib/components/machines/host-pressure.svelte";
  import {
    Activity,
    ArrowDown,
    ArrowUp,
    ChartLine,
    CircleCheck,
    Clock3,
    Cpu,
    HardDrive,
    Hourglass,
    MemoryStick,
    Radio,
    Server,
    TriangleAlert,
  } from "@lucide/svelte";
  import type { DashboardMachine, MachineDetail } from "@alphaping/db";

  import OverviewSection from "#lib/components/machines/overview-section.svelte";
  import HistoryPanel from "#lib/components/machines/history-panel.svelte";
  import type { MachineMetric } from "#lib/components/machines/history-panel.svelte";
  import { formatBytes, formatPercent, formatRate } from "#lib/utils/format.ts";

  let { detail, latest }: { detail: MachineDetail; latest: DashboardMachine } = $props();
  const hasTelemetry = $derived(latest.observedAt !== null);
  let selectedMetric = $state<MachineMetric | null>(null);

  function formatTimestamp(value: number | null) {
    if (value === null) return "Never";
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "medium",
    }).format(value);
  }

  function formatLoad(value: number | null) {
    return value === null ? "Unknown" : (value / 1_000).toFixed(2);
  }

  function formatUptime(value: number | null) {
    if (value === null) return "Unknown";
    const days = Math.floor(value / 86_400);
    const hours = Math.floor((value % 86_400) / 3_600);
    const minutes = Math.floor((value % 3_600) / 60);
    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${minutes}m`;
    return `${minutes}m`;
  }

  function formatSource(value: string) {
    return value.replaceAll("_", " ").replaceAll("-", " ");
  }
</script>

<div class="metric-strip" aria-label="Current machine metrics">
  <div>
    <span>
      <Cpu size={13} />CPU<button
        type="button"
        title="View CPU history"
        aria-label="View CPU history"
        onclick={() => (selectedMetric = "cpu")}
      >
        <ChartLine size={13} />
      </button>
    </span>
    <strong>{hasTelemetry ? formatPercent(latest.cpuPermille) : "—"}</strong>
  </div>
  {#if latest.cpuStealPermille !== null}
    <div>
      <span><Hourglass size={13} />CPU steal</span>
      <strong>{formatPercent(latest.cpuStealPermille)}</strong>
    </div>
  {/if}
  <div>
    <span>
      <MemoryStick size={13} />Memory<button
        type="button"
        title="View memory history"
        aria-label="View memory history"
        onclick={() => (selectedMetric = "memory")}
      >
        <ChartLine size={13} />
      </button>
    </span>
    <strong>{hasTelemetry ? formatBytes(latest.memoryUsedBytes) : "—"}</strong>
    <small>of {hasTelemetry ? formatBytes(latest.memoryTotalBytes) : "—"}</small>
  </div>
  <div>
    <span>
      <HardDrive size={13} />Storage<button
        type="button"
        title="View storage history"
        aria-label="View storage history"
        onclick={() => (selectedMetric = "storage")}
      >
        <ChartLine size={13} />
      </button>
    </span>
    <strong>{hasTelemetry ? formatBytes(latest.storageUsedBytes) : "—"}</strong>
    <small>of {hasTelemetry ? formatBytes(latest.storageTotalBytes) : "—"}</small>
  </div>
  <div>
    <span><Activity size={13} />Load 1m</span><strong>{formatLoad(latest.load1mMilli)}</strong>
  </div>
  <div>
    <span><Clock3 size={13} />Uptime</span><strong>{formatUptime(latest.uptimeSeconds)}</strong>
  </div>
  <div>
    <span>
      <ArrowDown size={13} />Download<button
        type="button"
        title="View network history"
        aria-label="View network history"
        onclick={() => (selectedMetric = "network")}
      >
        <ChartLine size={13} />
      </button>
    </span>
    <strong>{hasTelemetry ? formatRate(latest.networkRxBps) : "—"}</strong>
    <small>{hasTelemetry ? formatBytes(latest.networkRxTotal) : "—"} total</small>
  </div>
  <div>
    <span><ArrowUp size={13} />Upload</span>
    <strong>{hasTelemetry ? formatRate(latest.networkTxBps) : "—"}</strong>
    <small>{hasTelemetry ? formatBytes(latest.networkTxTotal) : "—"} total</small>
  </div>
</div>

{#if !detail.agent}
  <div class="notice">
    <Radio size={16} />
    <div>
      <strong>Waiting for enrollment</strong><span>Install the Agent to begin reporting.</span>
    </div>
  </div>
{/if}

<HostPressure machine={latest} />

<HistoryPanel
  endpoint={`/${detail.workspace.slug}/machines/${detail.machine.id}/metrics`}
  bind:selectedMetric
/>

<OverviewSection title="System and Agent" icon={Server}>
  {#snippet status()}
    {#if detail.lastError}
      <span class="error-code" title="Last error">
        <TriangleAlert size={12} aria-label="Last error" />
        <span>{detail.lastError.code}</span>
      </span>
    {:else if detail.agent}
      Agent {detail.agent.version}
    {/if}
  {/snippet}
  <dl class="detail-grid">
    <div>
      <dt>Expected host</dt>
      <dd>{detail.machine.expectedHost ?? "Not set"}</dd>
    </div>
    <div>
      <dt>Hostname</dt>
      <dd>{detail.agent?.hostname ?? "Unknown"}</dd>
    </div>
    <div>
      <dt>Operating system</dt>
      <dd>
        {detail.agent
          ? [detail.agent.osName ?? detail.agent.platform, detail.agent.osVersion]
              .filter(Boolean)
              .join(" ")
          : "Unknown"}
      </dd>
    </div>
    <div>
      <dt>Kernel</dt>
      <dd>{detail.agent?.kernelVersion ?? "Unknown"}</dd>
    </div>
    <div>
      <dt>Architecture</dt>
      <dd>{detail.agent?.arch ?? "Unknown"}</dd>
    </div>
    <div>
      <dt>Agent version</dt>
      <dd>{detail.agent?.version ?? "Not enrolled"}</dd>
    </div>
    <div>
      <dt>Agent enrolled</dt>
      <dd>{formatTimestamp(detail.agent?.enrolledAt ?? null)}</dd>
    </div>
    <div>
      <dt>Agent contact</dt>
      <dd>{formatTimestamp(detail.agent?.lastSeenAt ?? null)}</dd>
    </div>
    <div>
      <dt>Telemetry received</dt>
      <dd>{formatTimestamp(detail.latestReceivedAt)}</dd>
    </div>
    <div>
      <dt>Sampling</dt>
      <dd>{detail.machine.samplingIntervalSeconds} seconds</dd>
    </div>
    <div>
      <dt>Durable report</dt>
      <dd>{detail.machine.reportIntervalSeconds} seconds</dd>
    </div>
    <div>
      <dt>Offline threshold</dt>
      <dd>{detail.machine.offlineAfterSeconds} seconds</dd>
    </div>
    <div>
      <dt>Config revision</dt>
      <dd>{detail.agent?.appliedConfigRevision ?? 0} / {detail.machine.desiredConfigRevision}</dd>
    </div>
    <div class="last-error">
      <dt>Last error</dt>
      {#if detail.lastError}
        <dd class="error-detail">
          <span><TriangleAlert size={12} />{detail.lastError.code}</span>
          <small>
            {formatSource(detail.lastError.sourceLabel)}
            <time>{formatTimestamp(detail.lastError.occurredAt)}</time>
          </small>
        </dd>
      {:else}
        <dd class="clear-detail"><CircleCheck size={12} />No recent reported errors</dd>
      {/if}
    </div>
  </dl>
</OverviewSection>

<style>
  .metric-strip {
    display: grid;
    padding-bottom: var(--space-5);
  }

  .metric-strip > div {
    min-width: 0;
    padding: 0 var(--space-4);
    border-right: 1px solid var(--border);
  }

  .metric-strip > div:first-child {
    padding-left: 0;
  }

  .metric-strip > div:last-child {
    border-right: 0;
  }

  .metric-strip span,
  .metric-strip strong,
  .metric-strip small {
    display: flex;
  }

  .metric-strip span {
    min-height: 24px;
    align-items: center;
    gap: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  .metric-strip span button {
    display: inline-grid;
    width: 24px;
    height: 24px;
    margin-left: auto;
    place-items: center;
    border: 0;
    border-radius: var(--radius-button);
    color: var(--text-faint);
    background: transparent;
    cursor: pointer;
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .metric-strip span button:hover {
    color: var(--accent);
    background: var(--surface-subtle);
  }

  .metric-strip strong {
    display: block;
    margin-top: var(--space-1);
    overflow: hidden;
    font-family: var(--font-mono);
    font-size: var(--text-lg);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .metric-strip small {
    margin-top: 2px;
    overflow: hidden;
    color: var(--text-faint);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .notice {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin-bottom: var(--space-4);
    padding: var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-control);
    color: var(--text-muted);
    background: var(--surface);
  }

  .notice strong,
  .notice span {
    display: block;
  }

  .notice strong {
    color: var(--text);
    font-size: var(--text-sm);
  }

  .notice span {
    margin-top: 2px;
    font-size: var(--text-xs);
  }

  .error-code {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: var(--space-1);
    color: var(--status-down);
    font-family: var(--font-mono);
  }

  .error-code span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .detail-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    margin: 0;
    border-bottom: 1px solid var(--border);
  }

  .detail-grid > div {
    min-width: 0;
    padding: var(--space-3);
  }

  .detail-grid dt {
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  .detail-grid dd {
    overflow-wrap: anywhere;
    margin: var(--space-1) 0 0;
    overflow: hidden;
    font-family: var(--font-mono);
    font-size: var(--text-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .detail-grid .last-error {
    grid-column: span 2;
  }

  .detail-grid .error-detail,
  .detail-grid .clear-detail,
  .detail-grid .error-detail span {
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }

  .detail-grid .error-detail {
    align-items: flex-start;
    flex-direction: column;
    color: var(--status-down);
  }

  .detail-grid .error-detail small {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-3);
    overflow: hidden;
    max-width: 100%;
    color: var(--text-faint);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .detail-grid .clear-detail {
    color: var(--status-healthy);
  }

  @container (width > 1100px) {
    .metric-strip {
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 1fr);
    }

    .metric-strip > div {
      padding-inline: var(--space-3);
    }
  }

  @container (820px < width <= 1100px) {
    .metric-strip {
      grid-template-columns: repeat(4, minmax(0, 1fr));
      row-gap: var(--space-5);
    }
    .metric-strip > div:nth-child(4n + 1) {
      padding-left: 0;
    }
    .metric-strip > div:nth-child(4n) {
      border-right: 0;
    }
    .detail-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @container (max-width: 820px) {
    .metric-strip,
    .detail-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .metric-strip {
      row-gap: var(--space-3);
    }

    .metric-strip > div:nth-child(odd) {
      padding-left: 0;
    }

    .metric-strip > div:nth-child(even) {
      border-right: 0;
    }
  }

  @container (max-width: 520px) {
    .metric-strip > div {
      padding: 0 var(--space-3);
    }

    .metric-strip > div:nth-child(odd) {
      padding-left: 0;
    }

    .detail-grid {
      grid-template-columns: minmax(0, 1fr);
    }
    .detail-grid dd {
      white-space: normal;
    }
    .metric-strip span {
      min-height: 44px;
    }

    .detail-grid .last-error {
      grid-column: auto;
    }
  }
</style>
