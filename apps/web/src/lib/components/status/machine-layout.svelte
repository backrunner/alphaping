<script lang="ts">
  import { LayoutGrid, Rows3 } from "@lucide/svelte";
  import { useAppearance } from "#lib/appearance-context.ts";
  const preferences = useAppearance();
  const selected = $derived(
    preferences?.density === "site" ? preferences.defaults.density : preferences?.density,
  );
  const choices = [
    { density: "comfortable", label: "Card view", icon: LayoutGrid },
    { density: "compact", label: "Compact view", icon: Rows3 },
  ] as const;
</script>

<div role="group" aria-label="Machine layout">
  {#each choices as choice}
    <button
      type="button"
      aria-label={choice.label}
      title={choice.label}
      aria-pressed={selected === choice.density}
      onclick={() => preferences?.set("density", choice.density)}
    >
      <choice.icon size={16} />
    </button>
  {/each}
</div>

<style>
  div {
    display: flex;
    align-items: center;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-control);
    padding: 2px;
  }
  button {
    border: 0;
    width: 34px;
    height: 32px;
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
    border-radius: 6px;
    display: grid;
    place-items: center;
  }
  button:hover {
    color: var(--text);
    background: var(--surface-subtle);
  }
  button[aria-pressed="true"] {
    color: var(--accent);
    background: var(--accent-soft);
  }
  @media (max-width: 780px), (pointer: coarse) {
    div {
      padding: 0;
    }
  }
</style>
