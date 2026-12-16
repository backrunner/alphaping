<script lang="ts" module>
  import { flagCountries, readMachineFlag, type MachineFlag } from "@alphaping/contracts";

  const regions = new Intl.DisplayNames(["en"], { type: "region" });
  const countries = flagCountries
    .map((value) => ({ value, label: regions.of(value) ?? value }))
    .sort((a, b) => a.label.localeCompare(b.label, "en"));
</script>

<script lang="ts">
  import { ChevronDown, X } from "@lucide/svelte";
  import { Combobox } from "bits-ui";
  import SelectField from "#lib/components/ui/select/select.svelte";
  import MachineName from "./machine-name.svelte";

  let { name, flag }: { name: string; flag: MachineFlag | null } = $props();
  let country = $derived(flag?.country ?? "");
  let position = $derived<string>(flag?.position ?? "before");
  let query = $state<string | null>(null);
  let open = $state(false);
  let input = $state<HTMLInputElement | null>(null);
  const id = $props.id();
  const selected = $derived(country ? (regions.of(country) ?? country) : "");
  const preview = $derived(readMachineFlag(country, position));
  const matches = $derived.by(() => {
    const term = query?.trim().toLowerCase();
    if (!term) return countries;
    const rank = ({ value, label }: (typeof countries)[number]) =>
      value.toLowerCase() === term ? -1 : label.toLowerCase().indexOf(term);
    return countries
      .filter(
        ({ label, value }) => value.toLowerCase() === term || label.toLowerCase().includes(term),
      )
      .sort((a, b) => rank(a) - rank(b));
  });
</script>

<div class="fields two">
  <div class="country">
    <label for={id}>Country flag</label>
    <input type="hidden" name="flagCountry" value={country} />
    <Combobox.Root
      type="single"
      bind:value={country}
      bind:open
      items={countries}
      inputValue={selected}
      allowDeselect={false}
      onOpenChange={(next) => {
        if (!next) query = null;
      }}
    >
      <div class="picker" class:chosen={!!country}>
        <Combobox.Input
          {id}
          bind:ref={input}
          autocomplete="off"
          spellcheck="false"
          placeholder="No flag"
          aria-describedby={id + "-help"}
          onfocus={(event) => event.currentTarget.select()}
          onclick={() => (open = true)}
          oninput={(event) => {
            query = event.currentTarget.value;
            open = true;
          }}
        >
          {#snippet child({ props })}
            <input {...props} value={open ? (query ?? selected) : selected} />
          {/snippet}
        </Combobox.Input>
        {#if country}
          <button
            class="clear"
            type="button"
            aria-label="Remove flag"
            title="Remove flag"
            onclick={() => {
              country = "";
              query = null;
              open = false;
              input?.focus();
            }}
          >
            <X size={15} />
          </button>
        {/if}
        <Combobox.Trigger
          aria-label="Show countries and regions"
          title="Show countries and regions"
        >
          <ChevronDown size={15} />
        </Combobox.Trigger>
      </div>
      <Combobox.Portal>
        <Combobox.Content
          class="select-content flag-options"
          aria-label="Countries and regions"
          align="start"
          collisionPadding={12}
          sideOffset={5}
        >
          <Combobox.Viewport class="select-viewport">
            {#each matches as option (option.value)}
              <Combobox.Item class="select-item" value={option.value} label={option.label}>
                {option.label}<span class="code">{option.value}</span>
              </Combobox.Item>
            {:else}
              <p class="no-match">No matching country or region</p>
            {/each}
          </Combobox.Viewport>
        </Combobox.Content>
      </Combobox.Portal>
    </Combobox.Root>
    <small id={id + "-help"}>
      {preview
        ? "Visible to visitors when this machine is public."
        : "Search by country, region or two-letter code."}
    </small>
  </div>
  <label>
    Flag position
    <SelectField
      name="flagPosition"
      label="Flag position"
      bind:value={position}
      disabled={!country}
      options={[
        { value: "before", label: "Before name" },
        { value: "after", label: "After name" },
      ]}
    />
    {#if preview}
      <span class="preview" aria-live="polite">
        <MachineName name={name.trim() || "Machine name"} flag={preview} />
      </span>
    {/if}
  </label>
</div>

<style>
  .country {
    display: grid;
    align-content: start;
    gap: 6px;
    min-width: 0;
  }
  .picker {
    position: relative;
    min-width: 0;
  }
  .country .picker :global(input[role="combobox"]) {
    padding-right: var(--control-size);
    text-overflow: ellipsis;
  }
  .country .picker.chosen :global(input[role="combobox"]) {
    padding-right: calc(2 * var(--control-size));
  }
  .picker :global(button) {
    position: absolute;
    inset: 0 0 0 auto;
    display: grid;
    place-items: center;
    width: var(--control-size);
    color: var(--text-muted);
    background: transparent;
    border: none;
    border-radius: var(--radius-control);
    cursor: pointer;
  }
  .picker button.clear {
    right: var(--control-size);
  }
  .picker :global(button:hover) {
    color: var(--accent);
  }
  :global(.flag-options) {
    --bits-select-anchor-width: var(--bits-combobox-anchor-width);
    --bits-select-content-available-height: var(--bits-combobox-content-available-height);
    width: var(--bits-combobox-anchor-width);
  }
  .code,
  .no-match {
    color: var(--text-muted);
    font-size: var(--text-xs);
  }
  .no-match {
    padding: 8px;
    margin: 0;
  }
  .preview {
    min-width: 0;
    white-space: nowrap;
  }
</style>
