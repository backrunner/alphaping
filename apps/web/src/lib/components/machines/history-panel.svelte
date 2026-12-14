<script lang="ts">
  import { untrack } from "svelte";
  import { createRequestScope } from "#lib/state/request-scope.ts";
  import { AlertCircle, BarChart3, RefreshCw } from "@lucide/svelte";
  import { parseHostPressure } from "@alphaping/contracts";
  import type { MachineHistoryPoint } from "@alphaping/db";

  import OverviewSection from "#lib/components/machines/overview-section.svelte";
  import MachineHistoryCharts from "#lib/components/machines/machine-history-charts.svelte";

  export type MachineMetric = "cpu" | "memory" | "storage" | "network";

  let {
    endpoint,
    selectedMetric = $bindable<MachineMetric | null>(null),
  }: { endpoint: string; selectedMetric?: MachineMetric | null } = $props();

  const ranges = [
    { id: "1h", label: "1 hour", milliseconds: 3_600_000, resolution: "raw" },
    { id: "6h", label: "6 hours", milliseconds: 6 * 3_600_000, resolution: "raw" },
    { id: "24h", label: "24 hours", milliseconds: 24 * 3_600_000, resolution: "5m" },
    { id: "7d", label: "7 days", milliseconds: 7 * 86_400_000, resolution: "1h" },
    { id: "30d", label: "30 days", milliseconds: 30 * 86_400_000, resolution: "1h" },
  ] as const;

  let selectedRange = $state<(typeof ranges)[number]>(ranges[0]);
  let loadState = $state<"idle" | "loading" | "loaded" | "error">("idle");
  let points = $state<readonly MachineHistoryPoint[]>([]);
  let rangeEnd = $state(0);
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
        if (changed) {
          historyOpen = false;
          selectedMetric = null;
        }
      }
    });
    return () => {
      request?.cancel();
      request = null;
    };
  });

  $effect(() => {
    if (selectedMetric !== null) {
      historyOpen = true;
      if (loadState === "idle") void loadHistory();
    }
  });

  function isHistoryPoint(value: unknown): value is MachineHistoryPoint {
    if (!value || typeof value !== "object") return false;
    const point = value as Record<string, unknown>;
    const required = [
      "bucketStart",
      "sampleCount",
      "cpuAveragePermille",
      "cpuMaxPermille",
      "memoryAverageBytes",
      "storageMaxBytes",
      "networkRxBytes",
      "networkTxBytes",
    ].every((key) => typeof point[key] === "number");
    const nullable = [
      "memoryTotalBytes",
      "storageTotalBytes",
      "networkRxBps",
      "networkTxBps",
      "load1mMilli",
      "uptimeSeconds",
    ].every((key) => point[key] === null || typeof point[key] === "number");
    return required && nullable;
  }

  function parsePage(
    value: unknown,
  ): { points: readonly MachineHistoryPoint[]; nextCursor: string | null } | null {
    if (!value || typeof value !== "object") return null;
    const candidate = value as { points?: unknown; nextCursor?: unknown };
    if (
      !Array.isArray(candidate.points) ||
      !candidate.points.every(isHistoryPoint) ||
      (candidate.nextCursor !== null && typeof candidate.nextCursor !== "string")
    ) {
      return null;
    }
    const normalized = candidate.points.map((point) => {
      const pressure = parseHostPressure(point);
      const count = point.cpuStealSampleCount ?? 0;
      if (
        !Number.isSafeInteger(count) ||
        count < 0 ||
        count > point.sampleCount ||
        (count === 0) !== (pressure.cpuStealPermille === null)
      ) {
        throw new Error("History response is invalid");
      }
      return { ...point, ...pressure, cpuStealSampleCount: count };
    });
    return { points: normalized, nextCursor: candidate.nextCursor };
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
      const loaded: MachineHistoryPoint[] = [];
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
      rangeEnd = to;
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

<OverviewSection title="History" icon={BarChart3} bind:open={historyOpen} ontoggle={handleToggle}>
  <div class="body">
    <div class="ranges" aria-label="History range">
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
      <div class="state" aria-busy="true"><RefreshCw class="spin" size={17} />Loading history</div>
    {:else if loadState === "error"}
      <div class="state error" role="alert">
        <AlertCircle size={17} /><span>{errorMessage}</span>
        <button onclick={() => void loadHistory()}>Retry</button>
      </div>
    {:else if loadState === "loaded" && points.length === 0}
      <div class="state">No history is available for this range.</div>
    {:else if points.length > 0}
      <MachineHistoryCharts
        {points}
        rangeLabel={selectedRange.label}
        from={rangeEnd - selectedRange.milliseconds}
        to={rangeEnd}
        activeMetric={selectedMetric}
      />
    {/if}
  </div>
</OverviewSection>

<style>
  .body {
    min-height: 156px;
    padding: 0 0 var(--space-4);
  }

  .ranges {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    margin-bottom: var(--space-3);
  }

  .ranges button,
  .state button {
    height: 28px;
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
    font-weight: 650;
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
    min-height: 116px;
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

  :global(.spin) {
    animation: spin 800ms linear infinite;
  }

  @keyframes spin {
    to {
      rotate: 360deg;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.spin) {
      animation: none;
    }
  }
</style>
