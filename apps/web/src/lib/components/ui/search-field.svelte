<script lang="ts">
  import { Search } from "@lucide/svelte";

  let {
    label,
    placeholder = label,
    name,
    value = $bindable(""),
    maxlength,
  }: {
    label: string;
    placeholder?: string;
    name?: string;
    value?: string;
    maxlength?: number;
  } = $props();
</script>

<div class="search-field">
  <Search size={15} aria-hidden="true" />
  <input type="search" {name} {maxlength} bind:value aria-label={label} {placeholder} />
</div>

<style>
  .search-field {
    position: relative;
    min-width: 0;
    width: var(--search-width, 260px);
    max-width: 100%;
  }
  .search-field :global(svg) {
    position: absolute;
    left: 11px;
    top: 50%;
    transform: translateY(-50%);
    pointer-events: none;
    color: var(--text-muted);
  }
  .search-field input[type="search"] {
    width: 100%;
    height: var(--control-size);
    min-width: 0;
    padding: 0 10px 0 34px;
    border: 1px solid var(--field-border);
    border-radius: var(--radius-control);
    background: var(--surface);
    color: var(--text);
    font-size: var(--text-base);
    font-weight: 400;
  }
  .search-field input:hover {
    border-color: var(--border-strong);
  }
  @container (max-width: 680px) {
    .search-field {
      flex: 1 1 155px;
    }
  }
</style>
