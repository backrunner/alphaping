<script lang="ts">
  import { estimateTelemetryStorageGb } from "#lib/utils/telemetry-storage.ts";
  import type {
    WorkspaceSettingsPanel,
    RetentionSettings,
  } from "#lib/server/workspace-settings.ts";
  import InlineForm from "./inline-form.svelte";
  let {
    retention,
    storageCounts,
    estimatedStorageCapped,
  }: Pick<WorkspaceSettingsPanel, "retention" | "storageCounts" | "estimatedStorageCapped"> =
    $props();
  const fields = [
    ["rawDays", "Raw telemetry", 1, 90],
    ["rollup5mDays", "5-minute rollups", 7, 365],
    ["rollup1hDays", "Hourly rollups", 30, 3650],
    ["eventDays", "State events", 30, 3650],
    ["auditLogDays", "Audit log", 30, 3650],
    ["expiredAnnouncementGraceDays", "Expired announcements", 1, 90],
    ["softDeleteGraceDays", "Deleted resource recovery", 1, 90],
  ] as const;
  // Keep the local draft intact while other settings are being saved.
  // svelte-ignore state_referenced_locally
  let draft = $state<RetentionSettings>({ ...retention });
  const valid = $derived(
    fields.every(
      ([key, , min, max]) => Number.isInteger(draft[key]) && draft[key] >= min && draft[key] <= max,
    ),
  );
  const estimate = $derived(estimateTelemetryStorageGb({ ...storageCounts, retention: draft }));
</script>

<section class="panel" aria-labelledby="retention-title">
  <header class="panel-heading">
    <div>
      <h2 id="retention-title">Data retention</h2>
      <p>Shortening a period makes older records eligible for deletion.</p>
    </div>
  </header>
  <InlineForm action="?/retention" label="Save retention" primary>
    <div class="fields">
      {#each fields as [key, label, min, max]}
        <label>
          {label}<span>
            <input type="number" name={key} {min} {max} bind:value={draft[key]} required />days
          </span>
        </label>
      {/each}
    </div>
    <div class="estimate" aria-live="polite">
      <strong>
        {valid ? `${estimatedStorageCapped ? "≥ " : ""}${estimate.toFixed(2)} GB` : "—"}
      </strong>
      <span>
        {estimatedStorageCapped ? "Minimum estimated" : "Estimated"} telemetry storage. Retention does
        not change the D1 write rate.
      </span>
    </div>
  </InlineForm>
</section>

<style>
  .fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(210px, 100%), 1fr));
    gap: 18px;
  }
  label {
    font-weight: 550;
    font-size: 13px;
  }
  label span {
    display: flex;
    align-items: center;
    margin-top: 6px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-control);
    padding-right: 10px;
    font-size: 13px;
    font-weight: 400;
    color: var(--text-muted);
  }
  label span:has(input:user-invalid) {
    border-color: var(--status-down);
  }
  label span:focus-within {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }
  input {
    outline: 0;
    width: 100%;
    min-width: 0;
    padding: 0 10px;
    min-height: calc(var(--control-size) - 2px);
    color: var(--text);
    font-family: var(--font-mono);
    background: transparent;
    border: 0;
    border-radius: var(--radius-control);
  }
  .estimate {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    margin: 20px 0 0;
    padding: 16px 0;
    border-top: 1px solid var(--border);
    font-size: 13px;
    color: var(--text-muted);
  }
  .estimate strong {
    color: var(--text);
    font-family: var(--font-mono);
    font-size: 18px;
  }
</style>
