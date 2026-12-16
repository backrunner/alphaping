<script lang="ts">
  import "@fontsource-variable/geist";
  import "@fontsource-variable/geist-mono";
  import "../app.css";
  import { page } from "$app/state";
  import "#lib/components/ui/form-controls.css";

  let { children } = $props();
</script>

<svelte:head>
  <title>AlphaPing</title>
  {#if !("seo" in page.data) && !("kind" in page.data && "page" in page.data)}
    <meta name="description" content="Infrastructure and service monitoring control plane" />
  {/if}
</svelte:head>

{@render children()}
