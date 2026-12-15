<script lang="ts">
  import { onMount } from "svelte";
  import { RefreshCw } from "@lucide/svelte";
  import {
    isoDay,
    trafficLimitBytes,
    trafficUnits,
    trafficDirections,
    type MachineBilling,
  } from "@alphaping/contracts";
  import type { MachineTraffic } from "@alphaping/db";
  import Button from "#lib/components/ui/button/button.svelte";
  import { formatBytes } from "#lib/utils/format.ts";

  let {
    billing,
    revision,
    endpoint,
  }: { billing: MachineBilling; revision: number; endpoint: string } = $props();
  let usage = $state<MachineTraffic | null>(null);
  let loading = $state(true);
  let message = $state("");
  const limit = $derived(trafficLimitBytes(billing));
  const used = $derived(
    usage
      ? (billing.trafficDirection === "download" ? 0 : usage.uploaded) +
          (billing.trafficDirection === "upload" ? 0 : usage.downloaded)
      : 0,
  );
  const percent = $derived((used / limit) * 100);
  const controller = new AbortController();

  function volume(bytes: number) {
    const value = bytes / trafficUnits[billing.trafficUnit];
    if (value < 0.001) return formatBytes(bytes);
    return `${Number(value.toFixed(3))} ${billing.trafficUnit}`;
  }

  async function refresh() {
    loading = true;
    message = "";
    try {
      const response = await fetch(endpoint, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
      });
      if (response.status === 404) {
        usage = null;
        message = "Traffic data is unavailable. Reload to check your access and settings.";
        return;
      }
      if (!response.ok) throw new Error();
      const result: MachineTraffic = await response.json();
      if (result.revision !== revision) {
        usage = null;
        message = "Billing settings changed. Reload to see the current limit.";
        return;
      }
      usage = result;
    } catch {
      message = "Could not refresh traffic. Try again.";
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void refresh();
    return () => controller.abort();
  });
</script>

<section aria-label="Traffic usage" aria-busy={loading}>
  <header>
    <h3>Estimated traffic</h3>
    <Button variant="secondary" disabled={loading} onclick={refresh}>
      <RefreshCw size={14} />Refresh
    </Button>
  </header>
  {#if usage}
    <p class="details">
      <span>{isoDay(usage.start)} to {isoDay(usage.end)}</span>
      <span>{trafficDirections[billing.trafficDirection]}</span>
    </p>
    {#if usage.through !== null}
      <div class="amount" class:over={used >= limit}>
        <span><strong>{volume(used)}</strong> of {billing.trafficLimit} {billing.trafficUnit}</span>
        <span>{Math.floor(percent * 10) / 10}% used</span>
      </div>
      <div class="track" aria-hidden="true">
        <div class:over={used >= limit} style:width={`${Math.min(percent, 100)}%`}></div>
      </div>
      <div class="balance">
        <strong class:over={used >= limit}>
          {#if used === limit}Limit reached
          {:else if used > limit}{volume(used - limit)} over limit
          {:else}{volume(limit - used)} remaining{/if}
        </strong>
        <span>Resets {isoDay(usage.end)} at 00:00 UTC</span>
      </div>
      <p class="details">
        <span>Uploaded {volume(usage.uploaded)}</span>
        <span>Downloaded {volume(usage.downloaded)}</span>
        <span>
          Through {new Date(usage.through).toISOString().slice(0, 16).replace("T", " ")} UTC
        </span>
      </p>
      {#if usage.partial}<p class="warning">
          Some intervals are missing. Actual usage may be higher.
        </p>{/if}
    {:else}
      <p>No completed traffic summaries for this period yet.</p>
    {/if}
  {:else if loading}
    <p role="status">Loading usage…</p>
    <div class="track" aria-hidden="true"></div>
  {/if}
  {#if message}<p role="alert" class="over">{message}</p>{/if}
</section>

<style>
  section {
    display: grid;
    gap: var(--space-2);
    border-bottom: 1px solid var(--border);
    padding-block: var(--space-4);
    font-variant-numeric: tabular-nums;
  }
  header,
  .amount,
  .balance {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  p,
  h3 {
    margin: 0;
  }
  .details {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
  }
  h3 {
    font-size: var(--text-base);
  }
  p,
  .balance {
    font-size: var(--text-sm);
    color: var(--text-muted);
  }
  .amount {
    margin-top: var(--space-2);
  }
  .amount strong {
    font-size: var(--text-xl);
    font-weight: 600;
  }
  .track {
    height: 6px;
    border-radius: var(--radius-pill);
    background: var(--surface-strong);
    overflow: hidden;
  }
  .track > div {
    background: var(--accent);
    height: 100%;
  }
  .track > .over {
    background: var(--status-down);
  }
  .warning {
    color: var(--status-degraded);
  }
  .over {
    color: var(--status-down);
  }
</style>
