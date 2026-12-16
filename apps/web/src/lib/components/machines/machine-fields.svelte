<script lang="ts">
  import MachineFlagFields from "./machine-flag-fields.svelte";
  import { validity } from "#lib/components/ui/validity.ts";
  import type { MachineDetail } from "@alphaping/db";
  import { formatLocalDateTimeInput, localDateTime } from "#lib/utils/format.ts";

  let {
    machine,
    defaultInterval = 10,
  }: { machine?: MachineDetail["machine"]; defaultInterval?: number } = $props();
  let name = $derived(machine?.name ?? "");
  let expectedHost = $derived(machine?.expectedHost ?? "");
  let description = $derived(machine?.description ?? "");
  let containers = $derived(machine?.containersEnabled ?? false);
  let labels = $derived(
    Object.entries(machine?.labels ?? {})
      .map(([key, value]) => `${key}=${value}`)
      .join("\n"),
  );
  let sampling = $derived(machine?.samplingIntervalSeconds ?? defaultInterval);
  const initialReport = $derived(Math.ceil(60 / defaultInterval) * defaultInterval);
  let reporting = $derived(machine?.reportIntervalSeconds ?? initialReport);
  let offline = $derived(machine?.offlineAfterSeconds ?? Math.max(150, initialReport));
  let maintenanceUntil = $derived(formatLocalDateTimeInput(machine?.maintenanceUntil ?? null));
  const maintenance = $derived(localDateTime(maintenanceUntil));
  const cadenceId = $props.id();
  const mismatch = $derived(sampling > 0 && reporting >= 60 && reporting % sampling !== 0);
  const cadenceError = $derived(
    mismatch
      ? `Choose a report interval divisible by ${sampling}, such as ${Math.ceil(60 / sampling) * sampling} seconds.`
      : "",
  );
  const early = $derived(offline > 0 && offline < reporting);
</script>

<h2>Machine details</h2>
<div class="fields two">
  <label>
    Name<input
      name="name"
      bind:value={name}
      required
      minlength="2"
      maxlength="80"
      placeholder="edge-01"
    />
  </label>
  <label>
    Expected host or IP<input
      name="expectedHost"
      bind:value={expectedHost}
      maxlength="253"
      placeholder="edge.example.com"
    />
  </label>
  <label>
    Description<textarea
      name="description"
      maxlength="500"
      rows="2"
      placeholder="Singapore edge gateway"
      bind:value={description}></textarea>
  </label>
  <label>
    Labels<textarea
      name="labels"
      spellcheck="false"
      autocapitalize="none"
      rows="2"
      placeholder="region=sg&#10;role=gateway"
      bind:value={labels}></textarea><small>One key=value pair per line, up to 20.</small>
  </label>
</div>
<MachineFlagFields {name} flag={machine?.flag ?? null} />
<h2>Monitoring</h2>
<div class="fields three">
  <label>
    Sample every (s)<input
      type="number"
      name="samplingIntervalSeconds"
      min="1"
      max="300"
      bind:value={sampling}
      required
    />
  </label>
  <label>
    Report every (s)<input
      type="number"
      name="reportIntervalSeconds"
      min="60"
      max="900"
      bind:value={reporting}
      required
      use:validity={cadenceError}
      aria-invalid={mismatch}
      aria-describedby={cadenceId}
    />
  </label>
  <label>
    Offline after (s)<input
      type="number"
      name="offlineAfterSeconds"
      min={Math.max(60, reporting || 0)}
      max="86400"
      bind:value={offline}
      required
      aria-invalid={early}
      aria-describedby={cadenceId}
    />
  </label>
</div>
<p class="hint" class:invalid={mismatch || early} id={cadenceId} aria-live="polite">
  {#if mismatch}{cadenceError}
  {:else if early}The offline threshold must be at least {reporting} seconds.
  {:else if reporting && sampling && offline}The Agent sends {reporting / sampling}
    {reporting === sampling ? "sample" : "samples"} per report. After {offline} seconds without a report,
    the machine is marked offline.
  {:else}Enter all three intervals in seconds.{/if}
</p>
<label class="inline-check">
  <input type="checkbox" name="containersEnabled" bind:checked={containers} />Monitor containers on
  this machine
</label>
{#if machine}
  <label>
    Maintenance until<input
      type="datetime-local"
      name="maintenanceUntil"
      bind:value={maintenanceUntil}
      use:validity={maintenance.error}
    /><small>Leave empty to clear the maintenance window.</small>
  </label>
  <input type="hidden" name="timezoneOffsetMinutes" value={maintenance.offset} />
{/if}

<style>
  h2:not(:first-child) {
    padding-top: 18px;
    border-top: 1px solid var(--border);
  }
</style>
