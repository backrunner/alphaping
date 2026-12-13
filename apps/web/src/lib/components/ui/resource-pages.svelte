<script lang="ts">
  import { page } from "$app/state";
  import { SvelteURLSearchParams } from "svelte/reactivity";
  import type { ResourcePagination } from "@alphaping/db";
  let { pagination, description }: { pagination: ResourcePagination; description: string } =
    $props();
  function href(cursor: string, backwards = false) {
    const params = new SvelteURLSearchParams(page.url.searchParams.toString());
    params.set("cursor", cursor);
    if (backwards) params.set("direction", "before");
    else params.delete("direction");
    params.delete("page");
    return `?${params}`;
  }
</script>

{#if pagination.previousCursor || pagination.nextCursor}
  <nav aria-label="Resource groups">
    <span>{description}</span>
    {#if pagination.previousCursor}<a
        data-sveltekit-reset={false}
        href={href(pagination.previousCursor, true)}
      >
        Previous group
      </a>{/if}
    {#if pagination.nextCursor}<a data-sveltekit-reset={false} href={href(pagination.nextCursor)}>
        Next group
      </a>{/if}
  </nav>
{/if}

<style>
  nav {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 16px;
    color: var(--text-muted);
    font-size: 13px;
    margin-bottom: 12px;
  }
  span {
    flex: 1 1 250px;
  }
  a {
    color: var(--accent);
    padding: 8px 0;
  }
</style>
