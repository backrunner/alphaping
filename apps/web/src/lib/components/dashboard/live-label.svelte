<script lang="ts">
  import { Radio } from "@lucide/svelte";
  let { active, detail = false }: { active?: boolean | undefined; detail?: boolean | undefined } =
    $props();
</script>

{#if active}
  <span
    title={detail ? "This machine · 10 second readings" : "Visible machines · 10 second readings"}
  >
    <Radio size={14} aria-hidden="true" />Live
  </span>
{/if}

<style>
  span {
    display: inline-flex;
    gap: 5px;
    align-items: center;
    color: var(--status-healthy);
    font-size: var(--text-xs);
    font-weight: 560;
    vertical-align: middle;
  }
</style>
