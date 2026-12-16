<script lang="ts">
  import Disclosure from "#lib/components/ui/disclosure.svelte";
  import type { ChevronDown } from "@lucide/svelte";
  import type { Snippet } from "svelte";

  let {
    icon: Icon,
    title,
    status,
    children,
    open = $bindable(false),
    onOpenChange,
  }: {
    icon: typeof ChevronDown;
    title: string;
    status?: Snippet;
    children: Snippet;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
  } = $props();
</script>

<section aria-label={title}>
  <Disclosure bind:open {onOpenChange}>
    {#snippet label()}
      <Icon size={15} aria-hidden="true" />
      <span class="title">{title}</span>
      <span class="status">{@render status?.()}</span>
    {/snippet}
    {@render children()}
  </Disclosure>
</section>

<style>
  section {
    border-top: 1px solid var(--border);
  }

  .title {
    overflow-wrap: normal;
  }

  .status {
    min-width: 0;
    flex: 1;
    color: var(--text-muted);
    font-size: var(--text-xs);
    font-weight: 500;
    text-align: right;
    overflow-wrap: anywhere;
  }
</style>
