<script lang="ts">
  import { page } from "$app/state";
  import { Search } from "@lucide/svelte";
  import Button from "#lib/components/ui/button/button.svelte";
  let { member }: { member?: string | null } = $props();
  const query = $derived(page.url.searchParams.get("q") ?? "");
</script>

<form
  role="search"
  aria-label="Find resources"
  method="GET"
  action={page.url.pathname}
  data-sveltekit-reset={false}
>
  {#if member}<input type="hidden" name="view" value="permissions" /><input
      type="hidden"
      name="member"
      value={member}
    />{/if}
  <label>
    <Search size={15} /><input
      type="search"
      maxlength="100"
      value={query}
      name="q"
      placeholder="Find resource"
      aria-label="Resource name"
    />
  </label>
  <Button type="submit" variant="secondary">Search</Button>
  {#if query}<a
      href={member ? `?view=permissions&member=${encodeURIComponent(member)}` : page.url.pathname}
      data-sveltekit-reset={false}
    >
      Clear
    </a>{/if}
</form>

<style>
  form {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 16px;
  }
  form label {
    position: relative;
    flex: 1 1 172px;
    min-width: 0;
    max-width: 390px;
  }
  form label :global(svg) {
    position: absolute;
    top: 50%;
    left: 10px;
    transform: translateY(-50%);
    pointer-events: none;
  }
  form label input[type="search"] {
    padding-left: 32px;
  }
  a {
    padding: 8px;
    color: var(--accent);
    font-size: 13px;
  }
</style>
