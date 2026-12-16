<script lang="ts">
  import { workspaceTools } from "#lib/webmcp/navigation.ts";
  import WorkspaceShell from "#lib/components/layout/workspace-shell.svelte";

  let { data, children } = $props();

  $effect(() => workspaceTools(data.shell));
</script>

<WorkspaceShell shell={data.shell}>{@render children()}</WorkspaceShell>
