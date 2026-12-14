<script lang="ts">
  import { ChevronDown } from "@lucide/svelte";
  import type { Snippet } from "svelte";

  let {
    icon: Icon,
    title,
    status,
    children,
    open = $bindable(false),
    ontoggle,
  }: {
    icon: typeof ChevronDown;
    title: string;
    status?: Snippet;
    children: Snippet;
    open?: boolean;
    ontoggle?: (event: Event) => void;
  } = $props();
</script>

<section aria-label={title}>
  <details bind:open {ontoggle}>
    <summary>
      <Icon size={15} aria-hidden="true" />
      <span class="title">{title}</span>
      <span class="status">{@render status?.()}</span>
      <ChevronDown class="chevron" size={15} aria-hidden="true" />
    </summary>
    {@render children()}
  </details>
</section>

<style>
  section {
    border-top: 1px solid var(--border);
  }

  summary {
    display: flex;
    align-items: center;
    min-height: 44px;
    gap: var(--space-2);
    font-weight: 650;
    list-style: none;
    cursor: pointer;
  }

  summary::-webkit-details-marker {
    display: none;
  }

  .title {
    flex: none;
  }

  .status {
    min-width: 0;
    margin-left: auto;
    color: var(--text-muted);
    font-size: var(--text-xs);
    font-weight: 500;
    text-align: right;
    overflow-wrap: anywhere;
  }

  summary :global(svg) {
    flex: none;
  }

  summary :global(.chevron) {
    transition: rotate 120ms ease;
  }

  details[open] summary :global(.chevron) {
    rotate: 180deg;
  }

  @container (max-width: 360px) {
    summary {
      gap: var(--space-1);
      font-size: var(--text-sm);
    }

    summary > :global(svg:first-child) {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    summary :global(.chevron) {
      transition: none;
    }
  }
</style>
