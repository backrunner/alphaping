<script lang="ts">
  import { page } from "$app/state";
  import SearchField from "#lib/components/ui/search-field.svelte";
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
  <SearchField
    name="q"
    maxlength={100}
    label="Resource name"
    placeholder="Find resource"
    value={query}
  />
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
    --search-width: 390px;
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 16px;
  }
  a {
    padding: 8px;
    color: var(--accent);
    font-size: 13px;
  }
</style>
