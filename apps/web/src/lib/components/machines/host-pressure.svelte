<script lang="ts">
  import { Gauge } from "@lucide/svelte";
  import OverviewSection from "#lib/components/machines/overview-section.svelte";
  import type { DashboardMachine } from "@alphaping/db";
  import { assessHostPressure, PRESSURE_FRESH_MS } from "#lib/state/host-pressure.ts";
  import { formatBytes, formatPercent } from "#lib/utils/format.ts";

  let { machine, compact = false }: { machine: DashboardMachine; compact?: boolean } = $props();
  let now = $state(Date.now());
  const assessment = $derived(assessHostPressure(machine, now));
  const elevated = $derived(assessment?.level === "high" || assessment?.level === "elevated");
  const balloon = $derived(machine.balloonBytes === null ? "—" : formatBytes(machine.balloonBytes));
  const attached = $derived(
    machine.virtioBalloonAttached === null
      ? "Unknown"
      : machine.virtioBalloonAttached
        ? "Attached"
        : "Not detected",
  );

  // Expire an unchanged snapshot without polling a server.
  $effect(() => {
    const observed = machine.observedAt;
    now = Date.now();
    if (observed === null) return;
    const remaining = observed + PRESSURE_FRESH_MS - Date.now();
    if (remaining <= 0 || remaining > PRESSURE_FRESH_MS * 2) return;
    const timer = setTimeout(() => (now = Date.now()), remaining);
    return () => clearTimeout(timer);
  });

  function percent(value: number | null) {
    return value === null ? "—" : formatPercent(value);
  }
</script>

{#if assessment && compact}
  {#if elevated || assessment.level === "memory" || assessment.level === "stale"}
    <div class="summary" data-level={assessment.level}>
      <strong>{assessment.label}</strong>
      {#if assessment.level === "memory"}
        <span>{balloon}</span>
      {:else if elevated && (machine.balloonBytes ?? 0) > 0}
        <span><span class="label">Balloon</span> {balloon}</span>
      {/if}
    </div>
  {/if}
{:else if assessment}
  <OverviewSection title="Host contention" icon={Gauge}>
    {#snippet status()}
      <strong data-level={assessment.level}>{assessment.label}</strong>
    {/snippet}
    <dl>
      <div>
        <dt>CPU steal</dt>
        <dd>{percent(machine.cpuStealPermille)}</dd>
      </div>
      <div>
        <dt>5m median steal</dt>
        <dd>{percent(machine.cpuStealMedian5mPermille)}</dd>
      </div>
      <div>
        <dt>10s CPU pressure</dt>
        <dd>{percent(machine.cpuPressure10sPermille)}</dd>
      </div>
      <div>
        <dt>I/O wait</dt>
        <dd>{percent(machine.cpuIowaitPermille)}</dd>
      </div>
      <div>
        <dt>User + nice</dt>
        <dd>{percent(machine.cpuUserPermille)}</dd>
      </div>
      <div>
        <dt>System + IRQ</dt>
        <dd>{percent(machine.cpuSystemPermille)}</dd>
      </div>
      <div>
        <dt>VirtIO balloon</dt>
        <dd>{attached}</dd>
      </div>
      <div>
        <dt>Balloon memory</dt>
        <dd>{balloon}</dd>
      </div>
    </dl>
  </OverviewSection>
{/if}

<style>
  .summary,
  dl div {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  .summary {
    justify-content: space-between;
    flex-wrap: wrap;
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border);
  }

  strong {
    font-weight: 600;
  }

  [data-level="elevated"] {
    color: var(--status-degraded);
  }

  [data-level="high"] {
    color: var(--status-down);
  }

  .label {
    color: var(--text-muted);
    font-family: var(--font-sans);
  }

  .summary > span,
  dd {
    margin: 0;
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    color: var(--text);
  }

  dl {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-3) var(--space-8);
    margin: 0;
    padding: var(--space-1) 0 var(--space-4);
  }

  @container (max-width: 960px) {
    dl {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @container (max-width: 480px) {
    dl {
      grid-template-columns: minmax(0, 1fr);
      row-gap: var(--space-2);
    }

    dl div {
      justify-content: space-between;
    }
  }
</style>
