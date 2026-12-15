<script lang="ts">
  import { RotateCcw, SearchX } from "@lucide/svelte";

  let {
    hasSearch,
    hasStatus,
    clear,
  }: {
    hasSearch: boolean;
    hasStatus: boolean;
    clear: string | (() => void);
  } = $props();
</script>

{#snippet reset()}
  <RotateCcw size={14} />Clear filters
{/snippet}

<div class="no-results">
  <span class="mark" aria-hidden="true"><SearchX size={23} strokeWidth={1.75} /></span>
  <div role="status">
    <strong>No matching machines</strong>
    <p>
      {#if hasSearch && hasStatus}
        Try another search or change the status filter.
      {:else if hasSearch}
        Try a different machine name or description.
      {:else}
        Choose a different status to see more machines.
      {/if}
    </p>
  </div>
  {#if typeof clear === "string"}
    <a href={clear}>{@render reset()}</a>
  {:else}
    <button type="button" onclick={clear}>{@render reset()}</button>
  {/if}
</div>

<style>
  .no-results {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 32px 20px;
    gap: 16px;
    border-radius: var(--radius-panel);
    border: 1px solid var(--border);
    background: var(--surface);
  }
  .mark {
    display: grid;
    place-items: center;
    flex: none;
    width: 44px;
    aspect-ratio: 1;
    color: var(--accent);
    border-radius: 50%;
    background: var(--accent-soft);
  }
  strong {
    font-size: 15px;
    font-weight: 590;
  }
  p {
    font-size: var(--text-sm);
    line-height: 1.5;
    color: var(--text-muted);
    margin: 4px 0 0;
    text-wrap: balance;
  }
  button,
  a {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    gap: 7px;
    margin-left: 12px;
    min-height: max(36px, var(--control-size));
    padding: 0 12px;
    border-radius: var(--radius-button);
    border: 1px solid var(--border);
    background: var(--surface);
    font-size: var(--text-sm);
    font-weight: 550;
    text-decoration: none;
    color: var(--text);
    cursor: pointer;
  }
  button:hover,
  a:hover {
    color: var(--accent);
    border-color: currentColor;
    background: var(--accent-soft);
  }
  @media (max-width: 620px) {
    .no-results {
      flex-direction: column;
      gap: 12px;
      padding: 24px 16px;
      text-align: center;
    }
    button,
    a {
      margin: 4px 0 0;
    }
  }
</style>
