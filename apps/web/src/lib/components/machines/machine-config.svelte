<script lang="ts">
  import type { MachineDetail } from "@alphaping/db";
  import { Save } from "@lucide/svelte";
  import Button from "#lib/components/ui/button/button.svelte";
  import { saveForm } from "#lib/components/ui/save-form.ts";
  import MachineFields from "./machine-fields.svelte";
  let {
    machine,
    result,
  }: { machine: MachineDetail["machine"]; result: Record<string, unknown> | null } = $props();
</script>

<section>
  <header>
    <h2>Agent configuration</h2>
    <span>Revision {machine.desiredConfigRevision}</span>
  </header>
  <form method="POST" action="?/updateConfig" class="editor" use:saveForm>
    <MachineFields {machine} />
    {#if result?.kind === "machineConfig" && result.message}<p role="alert">
        {String(result.message)}
      </p>
    {:else if result?.kind === "machineConfig" && result.saved}<p role="status">
        Configuration saved as revision {String(result.revision)}.
      </p>{/if}
    <footer>
      <span class="hint">Changes apply when the Agent next connects.</span><Button type="submit">
        <Save size={15} /> Save configuration
      </Button>
    </footer>
  </form>
</section>

<style>
  section {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-panel);
    padding: 20px;
    max-width: 940px;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding-bottom: 16px;
    border-bottom: 1px solid var(--border);
    margin-bottom: 18px;
  }
  h2 {
    margin: 0;
    font-size: 18px;
  }
  span {
    color: var(--text-muted);
    font-size: 13px;
  }
  p {
    margin: 0;
    color: var(--status-healthy);
  }
  p[role="alert"] {
    color: var(--status-down);
  }
  @container (max-width:520px) {
    section {
      padding: 14px;
    }
  }
</style>
