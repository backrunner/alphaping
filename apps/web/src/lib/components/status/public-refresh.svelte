<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import { Check, RefreshCw } from "@lucide/svelte";

  let { labeled = false }: { labeled?: boolean } = $props();
  let refreshing = $state(false);
  let checked = $state(false);

  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    checked = false;
    try {
      await invalidateAll();
      checked = labeled;
    } finally {
      refreshing = false;
    }
  }

  $effect(() => {
    if (!checked) return;
    const timer = setTimeout(() => (checked = false), 2500);
    return () => clearTimeout(timer);
  });
</script>

<button
  type="button"
  class:labeled
  title={labeled ? undefined : "Refresh status"}
  aria-label={labeled ? undefined : refreshing ? "Refreshing status" : "Refresh status"}
  aria-busy={refreshing}
  aria-disabled={refreshing}
  onclick={refresh}
>
  {#if checked}<Check size={16} />{:else}<RefreshCw size={16} />{/if}
  {#if labeled}
    <span aria-live="polite">
      {refreshing ? "Refreshing…" : checked ? "Checked" : "Refresh status"}
    </span>
  {/if}
</button>

<style>
  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: max(38px, var(--control-size));
    min-height: max(38px, var(--control-size));
    padding: 0;
    border-radius: var(--radius-button);
    border: 1px solid var(--border);
    color: var(--text-muted);
    background: var(--surface);
    cursor: pointer;
  }
  button:hover,
  button[aria-disabled="true"] {
    color: var(--accent);
    background: var(--accent-soft);
  }
  button.labeled {
    width: auto;
    min-width: 164px;
    min-height: 44px;
    gap: 9px;
    padding: 0 18px;
    font-size: var(--text-base);
    font-weight: 560;
    background: var(--accent);
    color: var(--accent-ink);
    border-color: transparent;
    box-shadow: 0 3px 8px color-mix(in srgb, var(--accent) 16%, transparent);
    transition: background-color 140ms ease;
  }
  button.labeled:hover {
    background: var(--accent-hover);
  }
  button[aria-disabled="true"] {
    cursor: progress;
  }
  button[aria-disabled="true"] :global(svg) {
    animation: turn 0.8s linear infinite;
  }
  @keyframes turn {
    to {
      transform: rotate(360deg);
    }
  }
</style>
