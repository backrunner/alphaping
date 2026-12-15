<script module lang="ts">
  import { createSubscriber } from "svelte/reactivity";

  // Share one timer while relative timestamps are visible. No polling or server state.
  const subscribe = createSubscriber((update) => {
    const timer = setInterval(update, 10_000);
    return () => clearInterval(timer);
  });
</script>

<script lang="ts">
  import { formatRelativeTime } from "#lib/utils/format.ts";

  let { timestamp }: { timestamp: number | null } = $props();
  const relative = $derived.by(() => {
    subscribe();
    return formatRelativeTime(timestamp);
  });
  const date = $derived(timestamp === null ? null : new Date(timestamp));
</script>

{#if date && Number.isFinite(date.valueOf())}
  <time datetime={date.toISOString()} title={date.toLocaleString()}>
    {relative}
  </time>
{:else}
  Never
{/if}
