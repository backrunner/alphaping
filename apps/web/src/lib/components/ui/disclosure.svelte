<script lang="ts">
  import { ChevronDown } from "@lucide/svelte";
  import { Collapsible } from "bits-ui";
  import { flushSync, type Snippet } from "svelte";

  let {
    label,
    children,
    open = $bindable(false),
    onOpenChange,
    variant = "row",
    hidden = false,
  }: {
    label: Snippet;
    children: Snippet;
    open?: boolean;
    onOpenChange?: ((open: boolean) => void) | undefined;
    variant?: "row" | "group" | "compact" | "action" | "record";
    hidden?: boolean;
  } = $props();

  function revealInvalidField() {
    // The browser focuses the first invalid control immediately after validation.
    if (!open) flushSync(() => (open = true));
  }
</script>

<Collapsible.Root bind:open onOpenChange={(value) => onOpenChange?.(value)} {hidden}>
  <Collapsible.Trigger>
    {#snippet child({ props })}
      <button {...props} data-variant={variant}>
        {@render label()}
        <span class="indicator" aria-hidden="true"><ChevronDown size={15} /></span>
      </button>
    {/snippet}
  </Collapsible.Trigger>
  <Collapsible.Content>
    {#snippet child({ props })}
      <div {...props} oninvalidcapture={revealInvalidField}>
        {@render children()}
      </div>
    {/snippet}
  </Collapsible.Content>
</Collapsible.Root>

<style>
  button {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    min-height: 44px;
    padding: 4px 8px;
    border: 1px solid transparent;
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 600;
    text-align: start;
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  button > :global(svg) {
    flex: none;
  }
  .indicator {
    display: grid;
    place-items: center;
    margin-inline-start: auto;
    flex: none;
    color: var(--text-muted);
    transition: transform 150ms ease;
  }
  [data-variant="group"] {
    background: var(--surface-subtle);
    padding-inline: 12px;
    min-height: 40px;
  }
  [data-variant="group"][aria-expanded="true"] {
    margin-bottom: var(--space-3);
  }
  [data-variant="compact"],
  [data-variant="action"] {
    width: fit-content;
    max-width: 100%;
    min-height: 30px;
    gap: var(--space-1);
    font-size: var(--text-xs);
    color: var(--accent);
  }
  [data-variant="action"] {
    min-height: 34px;
    border-color: var(--border);
    color: var(--text);
    font-size: var(--text-sm);
  }
  [data-variant="record"] {
    font-weight: 400;
    padding: 0 12px;
    gap: 16px;
  }
  button:hover,
  button[aria-expanded="true"] {
    background: var(--surface-subtle);
  }
  [data-variant="group"]:hover,
  [data-variant="group"][aria-expanded="true"],
  [data-variant="action"]:hover {
    border-color: var(--border-strong);
  }
  button:hover .indicator,
  button[aria-expanded="true"] .indicator {
    color: var(--accent);
  }
  button[aria-expanded="true"] .indicator {
    transform: rotate(180deg);
  }
  @media (pointer: coarse) {
    button[data-variant] {
      min-height: 44px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .indicator {
      transition: none;
    }
  }
</style>
