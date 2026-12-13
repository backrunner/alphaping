<script lang="ts">
  import { Save, Settings } from "@lucide/svelte";
  import type { MachineDetail } from "@alphaping/db";

  import Button from "#lib/components/ui/button/button.svelte";
  import { formatLocalDateTimeInput } from "#lib/utils/format.ts";

  let {
    machine,
    result,
  }: { machine: MachineDetail["machine"]; result: Record<string, unknown> | null } = $props();
  const labels = $derived(
    Object.entries(machine.labels)
      .map(([key, value]) => `${key}=${value}`)
      .join("\n"),
  );
  let mounted = $state(false);
  let maintenanceUntil = $state("");
  const timezoneOffsetMinutes = $derived.by(() => {
    if (!mounted) return 0;
    if (maintenanceUntil) {
      const candidate = new Date(maintenanceUntil);
      if (Number.isFinite(candidate.getTime())) return candidate.getTimezoneOffset();
    }
    return new Date().getTimezoneOffset();
  });

  $effect(() => {
    const target = machine.maintenanceUntil;
    mounted = true;
    maintenanceUntil = formatLocalDateTimeInput(target);
  });
</script>

<section>
  <header>
    <div>
      <h2>Agent configuration</h2>
      <p>Changes are delivered with the next authenticated Agent exchange.</p>
    </div>
    <Settings size={17} />
  </header>

  <form method="POST" action="?/updateConfig">
    {#if result?.kind === "machineConfig" && result.message}
      <p class="result result--error" role="alert">{String(result.message)}</p>
    {:else if result?.kind === "machineConfig" && result.saved}
      <p class="result result--success" role="status">
        Configuration saved as revision {String(result.revision)}.
      </p>
    {/if}

    <div class="identity">
      <label>
        <span>Name</span><input name="name" value={machine.name} maxlength="80" required />
      </label>
      <label>
        <span>Expected host or IP</span><input
          name="expectedHost"
          value={machine.expectedHost ?? ""}
          maxlength="253"
        />
      </label>
    </div>
    <label>
      <span>Description</span><textarea name="description" maxlength="500" rows="3"
        >{machine.description}</textarea
      >
    </label>
    <label>
      <span>Labels</span><textarea name="labels" rows="3">{labels}</textarea><small>
        One key=value label per line, up to 20.
      </small>
    </label>
    <div class="intervals">
      <label>
        <span>Sample every</span><input
          type="number"
          name="samplingIntervalSeconds"
          value={machine.samplingIntervalSeconds}
          min="1"
          max="300"
          required
        /><small>seconds</small>
      </label>
      <label>
        <span>Report every</span><input
          type="number"
          name="reportIntervalSeconds"
          value={machine.reportIntervalSeconds}
          min="60"
          max="900"
          required
        /><small>divisible by sample interval</small>
      </label>
      <label>
        <span>Offline after</span><input
          type="number"
          name="offlineAfterSeconds"
          value={machine.offlineAfterSeconds}
          min="60"
          max="86400"
          required
        /><small>seconds</small>
      </label>
    </div>
    <div class="operations">
      <label>
        <span>Maintenance until</span><input
          type="datetime-local"
          name="maintenanceUntil"
          bind:value={maintenanceUntil}
        /><small>Leave empty to clear the maintenance window.</small>
      </label>
      <input type="hidden" name="timezoneOffsetMinutes" value={timezoneOffsetMinutes} />
      <label class="checkbox">
        <input type="checkbox" name="containersEnabled" checked={machine.containersEnabled} /><span>
          Enable container monitoring
        </span>
      </label>
    </div>
    <footer>
      <span>Current desired revision {machine.desiredConfigRevision}</span>
      <Button type="submit"><Save size={14} />Save configuration</Button>
    </footer>
  </form>
</section>

<style>
  section {
    max-width: var(--content-form);
  }

  header,
  footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }

  header {
    margin-bottom: var(--space-4);
  }

  h2,
  p {
    margin: 0;
  }

  h2 {
    font-size: var(--text-base);
    font-weight: 600;
  }

  header p {
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  form {
    display: grid;
    gap: var(--space-4);
    padding-block: var(--space-4);
    border-block: 1px solid var(--border);
  }

  .identity,
  .intervals,
  .operations {
    display: grid;
    gap: var(--space-3);
  }

  .identity,
  .operations {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .intervals {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  label > span {
    display: block;
    margin-bottom: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  input,
  textarea {
    width: 100%;
    height: 32px;
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-control);
    color: var(--text);
    background: var(--surface);
    font: inherit;
  }

  textarea {
    height: auto;
    min-height: 70px;
    padding-block: var(--space-2);
    resize: vertical;
  }

  input:focus,
  textarea:focus {
    border-color: var(--accent);
    outline: 2px solid var(--focus-ring);
  }

  label small {
    display: block;
    margin-top: var(--space-1);
    color: var(--text-faint);
    font-size: var(--text-xs);
  }

  .checkbox {
    display: flex;
    min-height: 32px;
    align-items: center;
    align-self: end;
    gap: var(--space-2);
  }

  .checkbox input {
    width: 15px;
    height: 15px;
  }

  .checkbox span {
    margin: 0;
  }

  .result {
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-control);
    font-size: var(--text-sm);
  }

  .result--error {
    color: var(--status-down);
    background: var(--status-down-bg);
  }

  .result--success {
    color: var(--status-healthy);
    background: var(--status-healthy-bg);
  }

  footer {
    padding-top: 2px;
  }

  footer > span {
    color: var(--text-faint);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
  }

  @container (max-width: 640px) {
    .identity,
    .operations {
      grid-template-columns: 1fr;
    }
  }

  @container (max-width: 420px) {
    .intervals {
      grid-template-columns: 1fr;
    }

    footer {
      align-items: stretch;
      flex-direction: column;
    }
  }
</style>
