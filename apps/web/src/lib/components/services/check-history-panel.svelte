<script lang="ts">
  import { untrack } from "svelte";
  import { createRequestScope } from "#lib/state/request-scope.ts";
  import type { CheckHistoryPoint } from "@alphaping/db";
  import { AlertCircle, BarChart3, ChevronDown, RefreshCw } from "@lucide/svelte";

  let { endpoint }: { endpoint: string } = $props();

  const ranges = [
    { id: "1h", label: "1 hour", milliseconds: 3_600_000, resolution: "raw" },
    { id: "6h", label: "6 hours", milliseconds: 6 * 3_600_000, resolution: "raw" },
    { id: "24h", label: "24 hours", milliseconds: 86_400_000, resolution: "5m" },
    { id: "7d", label: "7 days", milliseconds: 7 * 86_400_000, resolution: "1h" },
    { id: "30d", label: "30 days", milliseconds: 30 * 86_400_000, resolution: "1h" },
  ] as const;
  const states = new Set(["healthy", "degraded", "down", "unknown"]);

  type CheckState = "healthy" | "degraded" | "down" | "unknown";
  type ChartPoint = { timestamp: number; state: CheckState; latencyMs: number | null };

  let selectedRange = $state<(typeof ranges)[number]>(ranges[0]);
  let loadState = $state<"idle" | "loading" | "loaded" | "error">("idle");
  let points = $state<readonly CheckHistoryPoint[]>([]);
  let errorMessage = $state("");
  let historyOpen = $state(false);
  let request: ReturnType<typeof createRequestScope> | null = null;
  let resourceEndpoint = "";

  $effect(() => {
    const currentEndpoint = endpoint;
    untrack(() => {
      if (resourceEndpoint !== currentEndpoint) {
        const changed = resourceEndpoint !== "";
        resourceEndpoint = currentEndpoint;
        request?.cancel();
        request = null;
        points = [];
        errorMessage = "";
        loadState = "idle";
        if (changed) historyOpen = false;
      }
    });
    return () => {
      request?.cancel();
      request = null;
    };
  });

  const chartPoints = $derived(compact(points));
  const maximumLatency = $derived(Math.max(1, ...chartPoints.map((point) => point.latencyMs ?? 0)));

  function nullableNumber(value: unknown): value is number | null {
    return value === null || typeof value === "number";
  }

  function isPoint(value: unknown): value is CheckHistoryPoint {
    if (!value || typeof value !== "object") return false;
    const point = value as Record<string, unknown>;
    if (point.kind === "raw") {
      return (
        typeof point.observedAt === "number" &&
        typeof point.state === "string" &&
        states.has(point.state) &&
        nullableNumber(point.latencyMs) &&
        (point.failureCode === null || typeof point.failureCode === "string") &&
        (point.failureSummary === null || typeof point.failureSummary === "string")
      );
    }
    return (
      point.kind === "rollup" &&
      [
        "bucketStart",
        "totalCount",
        "healthyCount",
        "degradedCount",
        "downCount",
        "unknownCount",
      ].every((key) => typeof point[key] === "number") &&
      nullableNumber(point.latencyAverageMs) &&
      nullableNumber(point.latencyMaxMs)
    );
  }

  function parsePage(
    value: unknown,
  ): { points: readonly CheckHistoryPoint[]; nextCursor: string | null } | null {
    if (!value || typeof value !== "object") return null;
    const candidate = value as { points?: unknown; nextCursor?: unknown };
    if (
      !Array.isArray(candidate.points) ||
      !candidate.points.every(isPoint) ||
      (candidate.nextCursor !== null && typeof candidate.nextCursor !== "string")
    ) {
      return null;
    }
    return { points: candidate.points, nextCursor: candidate.nextCursor };
  }

  function normalized(point: CheckHistoryPoint): ChartPoint {
    if (point.kind === "raw") {
      return { timestamp: point.observedAt, state: point.state, latencyMs: point.latencyMs };
    }
    const state: CheckState =
      point.downCount > 0
        ? "down"
        : point.degradedCount > 0
          ? "degraded"
          : point.healthyCount > 0
            ? "healthy"
            : "unknown";
    return { timestamp: point.bucketStart, state, latencyMs: point.latencyAverageMs };
  }

  function rank(state: CheckState): number {
    return { unknown: 0, healthy: 1, degraded: 2, down: 3 }[state];
  }

  function compact(source: readonly CheckHistoryPoint[]): readonly ChartPoint[] {
    const normalizedPoints = source.map(normalized);
    const groupSize = Math.ceil(normalizedPoints.length / 120);
    if (groupSize <= 1) return normalizedPoints;
    const result: ChartPoint[] = [];
    for (let index = 0; index < normalizedPoints.length; index += groupSize) {
      const group = normalizedPoints.slice(index, index + groupSize);
      const first = group[0];
      if (!first) continue;
      const latencies = group.flatMap((point) =>
        point.latencyMs === null ? [] : [point.latencyMs],
      );
      result.push({
        timestamp: first.timestamp,
        state: group.reduce(
          (worst, point) => (rank(point.state) > rank(worst) ? point.state : worst),
          first.state,
        ),
        latencyMs:
          latencies.length === 0
            ? null
            : Math.round(latencies.reduce((total, value) => total + value, 0) / latencies.length),
      });
    }
    return result;
  }

  async function loadHistory() {
    request?.cancel();
    const pending = createRequestScope(30_000);
    request = pending;
    loadState = "loading";
    errorMessage = "";
    const to = Date.now();
    const url = new URL(endpoint, window.location.origin);
    url.searchParams.set("resolution", selectedRange.resolution);
    url.searchParams.set("from", String(to - selectedRange.milliseconds));
    url.searchParams.set("to", String(to));
    try {
      const loaded: CheckHistoryPoint[] = [];
      let cursor: string | null = null;
      for (let pageNumber = 0; pageNumber < 8; pageNumber += 1) {
        if (cursor) url.searchParams.set("cursor", cursor);
        const response = await fetch(url, {
          headers: { accept: "application/json" },
          signal: pending.signal,
        });
        if (!response.ok) throw new Error("History request failed");
        const body: unknown = await response.json();
        pending.signal.throwIfAborted();
        if (request !== pending) return;
        const page = parsePage(body);
        if (!page) throw new Error("History response is invalid");
        loaded.push(...page.points);
        cursor = page.nextCursor;
        if (cursor === null) break;
        if (pageNumber === 7) throw new Error("History response exceeded the page limit");
      }
      points = loaded;
      loadState = "loaded";
    } catch (cause) {
      if (request !== pending) return;
      errorMessage =
        cause instanceof TypeError
          ? "Could not load history. Check your connection and try again."
          : cause instanceof Error
            ? cause.message
            : "History is unavailable";
      loadState = "error";
    } finally {
      pending.dispose();
      if (request === pending) request = null;
    }
  }

  function handleToggle(event: Event) {
    if (
      event.currentTarget instanceof HTMLDetailsElement &&
      event.currentTarget.open &&
      loadState === "idle"
    ) {
      void loadHistory();
    }
  }

  function selectRange(range: (typeof ranges)[number]) {
    selectedRange = range;
    if (loadState !== "idle") void loadHistory();
  }
</script>

<details class="history" bind:open={historyOpen} ontoggle={handleToggle}>
  <summary>
    <span><BarChart3 size={12} />History</span><small>Load on demand</small><ChevronDown
      class="chevron"
      size={13}
    />
  </summary>
  <div class="body">
    <div class="ranges" aria-label="Check history range">
      {#each ranges as range}
        <button
          class:active={range.id === selectedRange.id}
          aria-pressed={range.id === selectedRange.id}
          disabled={loadState === "loading"}
          onclick={() => selectRange(range)}
        >
          {range.label}
        </button>
      {/each}
    </div>
    {#if loadState === "loading"}
      <div class="state" aria-busy="true"><RefreshCw class="spin" size={14} />Loading history</div>
    {:else if loadState === "error"}
      <div class="state error" role="alert">
        <AlertCircle size={14} /><span>{errorMessage}</span><button
          onclick={() => void loadHistory()}
        >
          Retry
        </button>
      </div>
    {:else if loadState === "loaded" && points.length === 0}
      <div class="state">No history is available for this range.</div>
    {:else if chartPoints.length > 0}
      <div class="charts">
        <section>
          <header><strong>State</strong><span>{selectedRange.label}</span></header>
          <div class="states" aria-hidden="true">
            {#each chartPoints as point (point.timestamp)}<i class={`status-${point.state}`}
              ></i>{/each}
          </div>
        </section>
        <section>
          <header><strong>Latency</strong><span>{maximumLatency} ms peak</span></header>
          <div class="bars" aria-hidden="true">
            {#each chartPoints as point (point.timestamp)}
              <i
                style={`--bar-height: ${Math.max(3, ((point.latencyMs ?? 0) / maximumLatency) * 100)}%`}
              ></i>
            {/each}
          </div>
        </section>
      </div>
      <table class="sr-only">
        <caption>Check history values</caption>
        <thead><tr><th>Time</th><th>Status</th><th>Latency</th></tr></thead>
        <tbody>
          {#each chartPoints as point (point.timestamp)}
            <tr>
              <td>{new Date(point.timestamp).toISOString()}</td><td>{point.state}</td><td>
                {point.latencyMs === null ? "No data" : `${point.latencyMs} ms`}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  </div>
</details>

<style>
  .history {
    grid-column: 2 / -1;
  }
  summary {
    display: grid;
    width: 100%;
    height: 28px;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2);
    color: var(--accent);
    font-size: var(--text-xs);
    font-weight: 620;
    list-style: none;
    cursor: pointer;
  }
  summary:hover {
    color: var(--accent-hover);
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary > span {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
  }
  summary small {
    color: var(--text-faint);
    font-size: var(--text-xs);
    font-weight: 400;
  }
  summary :global(.chevron) {
    transition: rotate 120ms ease;
  }
  details[open] summary :global(.chevron) {
    rotate: 180deg;
  }
  .body {
    min-height: 126px;
    padding: var(--space-2) 0 var(--space-1);
    border-top: 1px solid var(--border);
  }
  .ranges {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    margin-bottom: var(--space-2);
  }
  .ranges button,
  .state button {
    height: 26px;
    padding: 0 var(--space-2);
    border: 0;
    border-radius: var(--radius-button);
    color: var(--text-muted);
    background: transparent;
    font: inherit;
    font-size: var(--text-xs);
    cursor: pointer;
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }
  .ranges button:hover {
    color: var(--text);
  }
  .ranges button.active {
    color: var(--text);
    background: var(--surface-strong);
    font-weight: 620;
  }
  .ranges button:disabled {
    cursor: wait;
    opacity: 0.6;
  }
  .state {
    display: flex;
    flex-wrap: wrap;
    text-align: center;
    padding: var(--space-4);
    min-height: 86px;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
  .state.error {
    color: var(--status-down);
  }
  .state button {
    border: 1px solid var(--border);
    color: var(--text);
    background: var(--surface);
  }
  .state button:hover {
    border-color: var(--border-strong);
    background: var(--surface-subtle);
  }
  .charts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-4);
  }
  .charts header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
    margin-bottom: var(--space-2);
  }
  .charts strong {
    font-size: var(--text-xs);
    font-weight: 620;
  }
  .charts header span {
    color: var(--text-faint);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
  }
  .states,
  .bars {
    display: flex;
    height: 64px;
    align-items: flex-end;
    gap: 1px;
    border-block: 1px solid var(--border);
  }
  .states i {
    min-width: 1px;
    height: 100%;
    flex: 1;
    border-radius: 2px 2px 0 0;
    background: var(--text-faint);
    opacity: 0.75;
  }
  .states i.status-healthy {
    background: var(--status-healthy);
  }
  .states i.status-degraded {
    background: var(--status-degraded);
  }
  .states i.status-down {
    background: var(--status-down);
  }
  .bars i {
    min-width: 1px;
    height: var(--bar-height);
    flex: 1;
    border-radius: 2px 2px 0 0;
    background: var(--accent);
    opacity: 0.7;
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
  :global(.spin) {
    animation: spin 800ms linear infinite;
  }
  @keyframes spin {
    to {
      rotate: 360deg;
    }
  }
  @container (max-width: 640px) {
    .charts {
      grid-template-columns: 1fr;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    summary :global(.chevron) {
      transition: none;
    }
    :global(.spin) {
      animation: none;
    }
  }
</style>
