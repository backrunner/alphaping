<script lang="ts">
  import type { Snippet } from "svelte";
  let { title, description, children }: { title: string; description: string; children?: Snippet } =
    $props();
</script>

<header>
  <div>
    <h1>{title}</h1>
    <p>{description}</p>
  </div>
  {@render children?.()}
</header>

<style>
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  h1 {
    font-size: var(--text-xl);
    line-height: var(--leading-xl);
    margin: 0;
    font-weight: 620;
  }
  p {
    font-size: var(--text-base);
    line-height: 1.5;
    margin: 4px 0 0;
    color: var(--text-muted);
  }
</style>
