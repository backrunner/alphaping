<script lang="ts" module>
  import type { MachineFlag } from "@alphaping/contracts";

  const images = import.meta.glob<string>("/node_modules/flag-icons/flags/4x3/*.svg", {
    eager: true,
    query: "?url&no-inline",
    import: "default",
  });
  const countries = new Intl.DisplayNames(["en"], { type: "region" });
</script>

<script lang="ts">
  let { name, flag }: { name: string; flag: MachineFlag | null } = $props();
  const source = $derived(
    flag && images[`/node_modules/flag-icons/flags/4x3/${flag.country.toLowerCase()}.svg`],
  );
</script>

{#if flag && source}
  {@const label = countries.of(flag.country) ?? flag.country}
  {#snippet image()}
    <img src={source} alt={label} title={label} width="20" height="15" />
  {/snippet}
  <span class="flagged-name">
    {#if flag.position === "before"}{@render image()}{/if}
    <span class="name">{name}</span>
    {#if flag.position === "after"}{@render image()}{/if}
  </span>
{:else}
  {name}
{/if}

<style>
  .flagged-name {
    display: flex;
    align-items: center;
    gap: 0.42em;
    min-width: 0;
  }
  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  img {
    flex: none;
    width: clamp(18px, 1.25em, 30px);
    height: auto;
    aspect-ratio: 4 / 3;
    border-radius: 2px;
    outline: 1px solid color-mix(in srgb, var(--text) 12%, transparent);
    outline-offset: -1px;
  }
</style>
