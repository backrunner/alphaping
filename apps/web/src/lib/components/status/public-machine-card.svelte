<script lang="ts">
  import { ArrowDown, ArrowUp, ArrowUpRight, Box, Clock3, LockKeyhole } from "@lucide/svelte";
  import type { PublicStatusMachine } from "@alphaping/db";
  import { formatBytes, formatPercent, formatRate } from "#lib/utils/format.ts";
  import PublicTime from "./public-time.svelte";
  import StatusLabel from "./status-label.svelte";

  let { machine, workspaceSlug }: { machine: PublicStatusMachine; workspaceSlug: string } =
    $props();

  function capacity(name: string, used: number | null, total: number | null) {
    const [value, unit] = used === null ? ["—", ""] : formatBytes(used).split(" ");
    return {
      name,
      value,
      unit,
      detail: total === null ? "" : `of ${formatBytes(total)}`,
      percent: used === null || !total ? null : (100 * used) / total,
    };
  }
  const metrics = $derived([
    {
      name: "CPU",
      value: machine.cpuPermille === null ? "—" : formatPercent(machine.cpuPermille).slice(0, -1),
      unit: "%",
      detail: "Utilization",
      percent: machine.cpuPermille === null ? null : machine.cpuPermille / 10,
    },
    capacity("Memory", machine.memoryUsedBytes, machine.memoryTotalBytes),
    capacity("Storage", machine.storageUsedBytes, machine.storageTotalBytes),
  ]);
</script>

<a class="machine" href={`/status/${workspaceSlug}/machines/${machine.slug}`}>
  <div class="body" class:summary={machine.cpuPermille === null}>
    <header>
      <h3>{machine.name}</h3>
      <StatusLabel status={machine.state} />
      {#if machine.description || machine.containers.length}
        <div class="metadata">
          {#if machine.description}<p title={machine.description}>{machine.description}</p>{/if}
          {#if machine.containers.length}
            <span class="workloads">
              <Box size={13} />{machine.containers.length}
              {machine.containers.length === 1 ? "workload" : "workloads"}
            </span>
          {/if}
        </div>
      {/if}
    </header>
    {#if machine.cpuPermille !== null}
      <div class="metrics">
        {#each metrics as metric}
          <div class="metric">
            <span>{metric.name}</span>
            <strong>{metric.value}<small>{metric.unit}</small></strong>
            <span class="detail">{metric.detail}</span>
            <div class="meter" aria-hidden="true" class:missing={metric.percent === null}>
              <i style:width={`${Math.min(100, Math.max(0, metric.percent ?? 0))}%`}></i>
            </div>
          </div>
        {/each}
      </div>
      <footer>
        <div class="network">
          <span>
            <ArrowDown size={15} aria-label="Download" role="img" />
            {machine.networkRxBps === null ? "—" : formatRate(machine.networkRxBps)}
          </span>
          <span>
            <ArrowUp size={15} aria-label="Upload" role="img" />
            {machine.networkTxBps === null ? "—" : formatRate(machine.networkTxBps)}
          </span>
        </div>
        <span class="time"><Clock3 size={13} /><PublicTime timestamp={machine.observedAt} /></span>
      </footer>
    {:else}
      <div class="report">
        <span class="reason">
          {#if machine.observedAt === null}
            <Clock3 size={15} />Awaiting first report
          {:else}
            <LockKeyhole size={15} />Status only
          {/if}
        </span>
        {#if machine.observedAt !== null}
          <span class="time">
            <Clock3 size={13} /><PublicTime timestamp={machine.observedAt} />
          </span>
        {/if}
        <span class="details">Details <ArrowUpRight size={14} /></span>
      </div>
    {/if}
  </div>
</a>

<style>
  .machine {
    container-type: inline-size;
    min-width: 0;
    display: grid;
    border: 1px solid var(--border);
    border-radius: var(--radius-card);
    color: var(--text);
    background: var(--surface);
    box-shadow: var(--shadow-card);
    text-decoration: none;
    transition:
      box-shadow 160ms ease,
      border-color 160ms ease;
  }
  .machine:hover,
  .machine:focus-visible {
    box-shadow: var(--shadow-card-hover);
    border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
  }
  .machine:hover h3,
  .machine:focus-visible h3 {
    color: var(--accent);
  }
  .body {
    --inset: 20px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: var(--inset) var(--inset) 0;
    gap: var(--inset);
    min-width: 0;
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
  }
  header {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 4px 8px;
    align-items: start;
  }
  h3,
  p {
    margin: 0;
  }
  h3 {
    font-size: 17px;
    font-weight: 610;
    line-height: 22px;
  }
  .metadata {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    color: var(--text-muted);
  }
  .workloads {
    display: flex;
    gap: 4px;
    align-items: center;
    white-space: nowrap;
    line-height: 18px;
  }
  p {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    line-height: 18px;
  }
  .metrics {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
    margin-top: auto;
  }
  .metric {
    display: grid;
    gap: 4px;
    color: var(--text-muted);
    overflow-wrap: anywhere;
    grid-template-rows: auto 1fr auto auto;
  }
  .metric strong {
    color: var(--text);
    font-size: 20px;
    font-weight: 550;
    font-family: var(--font-mono);
    line-height: 1.3;
  }
  .metric small {
    margin-left: 3px;
    color: var(--text-muted);
    font-family: var(--font-sans);
    font-size: 12px;
    font-weight: 500;
  }
  .detail {
    color: var(--text-faint);
  }
  .meter {
    height: 6px;
    margin-top: 6px;
    border-radius: 2px;
    background: var(--surface-strong);
    mask-image: repeating-linear-gradient(
      90deg,
      black 0 calc(5% - 1px),
      transparent calc(5% - 1px) 5%
    );
  }
  .meter i {
    display: block;
    height: 100%;
    background: var(--accent);
  }
  .missing {
    visibility: hidden;
  }
  .report,
  .report span,
  footer,
  .network,
  footer span {
    display: flex;
    align-items: center;
  }
  @media (min-width: 681px) {
    :global(.machine-grid:has(.metadata)) .summary header {
      min-height: 44px;
      align-content: start;
    }
  }
  .report {
    container: report / size;
    flex: 1;
    min-height: 48px;
    flex-wrap: wrap;
    gap: 0 8px;
    border-top: 1px solid var(--border);
    color: var(--text-muted);
    justify-content: space-between;
  }
  .report span {
    gap: 6px;
  }
  .report .details {
    display: none;
    color: var(--accent);
  }
  @container report (min-height: 100px) {
    .reason {
      width: 100%;
      justify-content: center;
      height: calc(100% - 46px);
      font-size: var(--text-sm);
      border-bottom: 1px solid var(--border);
    }
    .reason::before,
    .reason::after {
      content: "";
      flex: 1;
      height: 26px;
      background: repeating-linear-gradient(130deg, transparent 0 5px, var(--border) 5px 6px);
      mask-image: linear-gradient(90deg, transparent, black, transparent);
    }
    .report .time,
    .report .details {
      height: 46px;
    }
    .report .details {
      display: inline-flex;
      margin-left: auto;
    }
  }
  footer {
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px;
    padding: 14px 0;
    border-top: 1px solid var(--border);
    color: var(--text-muted);
  }
  .network {
    gap: 12px;
    font-family: var(--font-mono);
    color: var(--text);
    font-weight: 500;
  }
  .network :global(svg) {
    color: var(--accent);
  }
  .time {
    white-space: nowrap;
  }
  .network span {
    white-space: nowrap;
  }
  footer span {
    gap: 4px;
  }
  :global([data-density="compact"]) .body {
    --inset: 14px;
  }
  :global([data-density="compact"]) footer {
    padding: 10px 0;
  }
  @container (max-width: 328px) {
    .body {
      --inset: 14px;
    }
    .metrics {
      gap: 10px;
    }
    .metric strong {
      font-size: 17px;
    }
    .network {
      gap: 8px;
      font-size: 11px;
    }
  }
  @container (min-width: 720px) {
    .body {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(280px, 1.4fr) auto;
      align-items: center;
      gap: 32px;
      padding-bottom: var(--inset);
    }
    .body.summary {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .report {
      container-type: normal;
      border-top: 0;
      gap: 24px;
    }
    .metrics {
      margin-top: 0;
    }
    footer {
      flex-direction: column;
      align-items: start;
      padding: 0 0 0 24px;
      border: 0;
      border-left: 1px solid var(--border);
    }
    .network {
      flex-direction: column;
      align-items: start;
      gap: 6px;
    }
  }
</style>
