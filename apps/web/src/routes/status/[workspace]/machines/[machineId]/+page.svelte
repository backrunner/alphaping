<script lang="ts">
  import { publicMachine } from "#lib/state/dashboard-live.ts";
  import { useDashboard } from "#lib/state/dashboard.svelte.ts";
  import { Box, Radio } from "@lucide/svelte";
  import PublicHead from "#lib/components/status/public-head.svelte";
  import PublicResource from "#lib/components/status/public-resource.svelte";
  import PublicMachineTrends from "#lib/components/status/public-machine-trends.svelte";
  import { formatBytes, formatPercent } from "#lib/utils/format.ts";
  let { data } = $props();
  const live = useDashboard(() => data.workspace.slug, "public", {
    machine: () => data.machine.slug,
  });
  const machine = $derived(publicMachine(data.machine, live.read(data.machine.slug)));
</script>

<PublicHead seo={data.seo} />
<PublicResource data={{ ...data, machine, updatedAt: machine.observedAt }}>
  {#if data.history}
    {#key data.machine.slug + data.history.range}
      <PublicMachineTrends {machine} history={data.history} />
    {/key}
  {:else}
    <section class="summary-only">
      <Radio size={18} />
      <div>
        {#if machine.observedAt === null}
          <strong>Awaiting first report</strong>
        {:else}
          <strong>Summary status only</strong><span>Resource metrics are not published.</span>
        {/if}
      </div>
    </section>
  {/if}

  {#if data.machine.containers.length > 0}
    <section class="containers" aria-labelledby="containers-title">
      <header>
        <div>
          <h2 id="containers-title">Containers</h2>
          <p>Explicitly published workloads</p>
        </div>
        <span>{data.machine.containers.length}</span>
      </header>
      <div class="container-list">
        {#each data.machine.containers as container (container.name)}
          <article>
            <Box size={15} />
            <div>
              <strong>{container.name}</strong><span>{container.state} · {container.health}</span>
            </div>
            {#if container.cpuPermille !== null}
              <small>
                {formatPercent(container.cpuPermille)} · {container.memoryUsedBytes === null
                  ? "—"
                  : formatBytes(container.memoryUsedBytes)}
              </small>
            {/if}
          </article>
        {/each}
      </div>
    </section>
  {/if}
</PublicResource>

<style>
  h2,
  p {
    margin: 0;
  }
  .summary-only {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-top: var(--space-6);
    padding: var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-card);
    color: var(--text-faint);
    background: var(--surface);
    box-shadow: var(--shadow-card);
  }

  .summary-only strong,
  .summary-only span {
    display: block;
  }

  .summary-only strong {
    color: var(--text);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .summary-only span {
    margin-top: var(--space-1);
    font-size: var(--text-xs);
  }

  .containers {
    margin-top: var(--space-8);
  }

  .containers > header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    margin-bottom: var(--space-3);
  }

  .containers h2 {
    font-size: var(--text-base);
    font-weight: 600;
  }

  .containers p {
    margin-top: var(--space-1);
  }
  .containers p,
  .containers > header > span {
    color: var(--text-faint);
    font-size: var(--text-xs);
  }

  .container-list {
    border-block: 1px solid var(--border);
  }

  .container-list article {
    display: grid;
    min-height: 52px;
    grid-template-columns: 20px minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2);
    border-bottom: 1px solid var(--border);
    color: var(--text-muted);
  }

  .container-list article:last-child {
    border-bottom: 0;
  }

  .container-list strong,
  .container-list span {
    display: block;
  }

  .container-list strong {
    color: var(--text);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .container-list span,
  .container-list small {
    margin-top: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  .container-list small {
    margin-top: 0;
    color: var(--text-faint);
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
</style>
