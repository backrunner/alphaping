<script lang="ts">
  import { validity } from "#lib/components/ui/validity.ts";
  import { formatLocalDateTimeInput, localDateTime } from "#lib/utils/format.ts";
  import SelectField from "#lib/components/ui/select/select.svelte";
  import { saveForm } from "#lib/components/ui/save-form.ts";
  import "./create-form.css";
  import { MAX_INCIDENT_SERVICES } from "#lib/utils/incident-limits.ts";
  import Button from "#lib/components/ui/button/button.svelte";

  let {
    services,
    error,
    oncancel,
  }: {
    services: readonly { id: string; name: string; canManage: boolean }[];
    error?: string;
    oncancel: () => void;
  } = $props();
  let startsAt = $state(formatLocalDateTimeInput(Date.now()));
  const start = $derived(localDateTime(startsAt));
  const options = $derived(services.filter((service) => service.canManage));
  let selected = $state<string[]>([]);
  let query = $state("");
  let selectedOnly = $state(false);
  const matches = $derived(
    new Set(
      options
        .filter(
          (service) =>
            (!selectedOnly || selected.includes(service.id)) &&
            service.name.toLowerCase().includes(query.trim().toLowerCase()),
        )
        .map((service) => service.id),
    ),
  );
</script>

<section id="create-incident-panel" class="incident-create" aria-labelledby="create-incident-title">
  <header>
    <div>
      <h2 id="create-incident-title">Create incident</h2>
      <span>The first update is published immediately.</span>
    </div>
  </header>
  <form class="editor" use:saveForm={{ onSuccess: oncancel }} method="POST" action="?/incident">
    <input type="hidden" name="timezoneOffsetMinutes" value={start.offset} />
    {#if error}<p class="form-error" role="alert">{error}</p>{/if}
    <label>
      <span>Title</span><input
        name="title"
        required
        maxlength="120"
        placeholder="API requests failing"
      />
    </label>
    <label>
      <span>Initial update</span><textarea
        name="summary"
        required
        maxlength="2000"
        rows="3"
        placeholder="We are investigating elevated errors."></textarea>
    </label>
    <div class="fields three">
      <label>
        <span>Severity</span><SelectField
          name="severity"
          label="Severity"
          value="minor"
          options={[
            { value: "minor", label: "Minor" },
            { value: "major", label: "Major" },
            { value: "critical", label: "Critical" },
          ]}
        />
      </label>
      <label>
        <span>Impact</span><SelectField
          name="impact"
          label="Impact"
          value="degraded"
          options={[
            { value: "degraded", label: "Degraded" },
            { value: "down", label: "Down" },
          ]}
        />
      </label>
      <label>
        <span>Started</span><input
          type="datetime-local"
          name="startsAt"
          bind:value={startsAt}
          use:validity={start.error}
          required
        />
      </label>
    </div>
    <fieldset>
      <legend>Affected services · {selected.length} of {MAX_INCIDENT_SERVICES} selected</legend>
      {#if !selected.length}<p class="hint">Select at least one affected service.</p>{/if}
      {#if options.length > 8}
        <div class="service-filter">
          <input
            type="search"
            bind:value={query}
            placeholder="Find services"
            aria-label="Find affected services"
          />
          <label class="inline-check">
            <input type="checkbox" bind:checked={selectedOnly} />Selected only
          </label>
        </div>
      {/if}
      <div class="service-options">
        {#each options as service (service.id)}
          <label class="inline-check" hidden={!matches.has(service.id)}>
            <input
              type="checkbox"
              name="serviceIds"
              value={service.id}
              bind:group={selected}
              disabled={selected.length >= MAX_INCIDENT_SERVICES && !selected.includes(service.id)}
            />
            {service.name}
          </label>
        {/each}
        {#if !matches.size}<p>No matching services</p>{/if}
      </div>
    </fieldset>
    <div class="actions">
      <Button type="submit" disabled={!selected.length}>Create incident</Button><Button
        type="button"
        variant="secondary"
        onclick={oncancel}
      >
        Cancel
      </Button>
    </div>
  </form>
</section>

<style>
  fieldset {
    margin: 0;
    min-width: 0;
    border: 0;
    padding: 0;
  }
  legend {
    font-size: 13px;
    font-weight: 550;
    margin-bottom: 8px;
  }
  .service-filter {
    display: flex;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
    margin-bottom: 10px;
  }
  .service-filter input[type="search"] {
    max-width: 360px;
    flex: 1 1 170px;
  }
  .service-options {
    display: grid;
    gap: 6px;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 225px), 1fr));
    max-height: 212px;
    overflow-y: auto;
    padding: 4px;
  }
  .service-options label {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 36px;
    border-radius: var(--radius-control);
    border: 1px solid var(--border);
    padding: 6px 10px;
    overflow-wrap: anywhere;
    cursor: pointer;
    font-size: 13px;
  }
  .service-options label[hidden] {
    display: none;
  }
  .service-options label:has(input:checked) {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 6%, var(--surface));
  }
  .service-options label:has(input:disabled) {
    color: var(--text-muted);
    cursor: default;
  }
  .service-options p {
    color: var(--text-muted);
    font-size: 13px;
  }
</style>
