<script lang="ts">
  import { Combobox } from "bits-ui";
  import { ChevronDown } from "@lucide/svelte";
  import type { NotificationPanel } from "#lib/server/notifications.ts";
  import { saveForm } from "#lib/components/ui/save-form.ts";
  import Button from "#lib/components/ui/button/button.svelte";
  let {
    resources,
    channels,
  }: { resources: NotificationPanel["resources"]; channels: NotificationPanel["channels"] } =
    $props();
  let open = $state(false);
  let query = $state("");
  let selected = $state("");
  let dimension = $state("availability");
  const options = $derived(
    resources.map((resource) => ({
      value: `${resource.type}|${resource.id}`,
      label: `${resource.name} · ${resource.type}`,
    })),
  );
  const matches = $derived(
    options.filter((option) => option.label.toLowerCase().includes(query.toLowerCase())),
  );
  const service = $derived(selected.startsWith("service|"));
  let channel = $derived(channels[0]?.id ?? "");
</script>

<form
  class="editor"
  method="POST"
  action="?/createRule"
  use:saveForm={{
    onSuccess: () => {
      selected = "";
      query = "";
    },
  }}
>
  <div class="route">
    <div class="resource">
      <span>Resource</span>
      <Combobox.Root
        type="single"
        name="resource"
        bind:value={selected}
        bind:open
        items={options}
        onOpenChange={(open) => {
          if (!open) query = "";
        }}
        onValueChange={(value) => {
          if (value.startsWith("service|") && dimension === "resource") dimension = "availability";
        }}
      >
        <div class="pick">
          <Combobox.Input
            aria-label="Monitored resource"
            placeholder="Find a machine or service"
            onclick={() => (open = true)}
            oninput={(event) => {
              query = event.currentTarget.value;
              open = true;
              selected = "";
            }}
          />
          <Combobox.Trigger aria-label="Show resources" title="Show resources">
            <ChevronDown size={16} />
          </Combobox.Trigger>
        </div>
        <Combobox.Portal>
          <Combobox.Content class="resource-options" sideOffset={5} align="start">
            <Combobox.Viewport>
              {#each matches as option (option.value)}
                <Combobox.Item class="resource-option" value={option.value} label={option.label}>
                  {option.label}
                </Combobox.Item>
              {:else}<p>No matching resources</p>{/each}
            </Combobox.Viewport>
          </Combobox.Content>
        </Combobox.Portal>
      </Combobox.Root>
    </div>
    <label>
      Event<select name="dimension" bind:value={dimension}>
        <option value="availability">Availability</option>
        {#if !service}<option value="resource">Resource threshold</option>{/if}
        <option value="recovery">Recovery</option>
      </select>
    </label>
    <label>
      Channel<select name="channelId" bind:value={channel} required>
        {#each channels as item (item.id)}<option value={item.id}>{item.name}</option>{/each}
      </select>
    </label>
    <Button type="submit" disabled={!selected || !channel || !!query}>Add route</Button>
  </div>
</form>

<style>
  .route {
    display: grid;
    grid-template-columns: minmax(0, 1.5fr) repeat(2, minmax(0, 1fr)) auto;
    gap: 12px;
    align-items: end;
  }
  .resource {
    min-width: 0;
    display: grid;
    gap: 6px;
    font-size: 13px;
    font-weight: 550;
    line-height: 20px;
  }
  .pick {
    position: relative;
  }
  .pick :global(input[role="combobox"]) {
    padding-right: 42px;
  }
  .pick :global(button) {
    position: absolute;
    inset: 1px 1px 1px auto;
    display: grid;
    place-items: center;
    width: 36px;
    cursor: pointer;
    background: transparent;
    border: none;
    color: var(--text-muted);
  }
  :global(.resource-options) {
    width: var(--bits-combobox-anchor-width);
    max-width: calc(100vw - 32px);
    max-height: min(300px, var(--bits-combobox-content-available-height, 300px));
    overflow: auto;
    z-index: var(--z-dropdown);
    padding: 5px;
    border: 1px solid var(--border);
    border-radius: var(--radius-card);
    box-shadow: var(--shadow-popover);
    background: var(--surface);
    font-size: 14px;
  }
  :global(.resource-option) {
    padding: 8px;
    border-radius: var(--radius-control);
    overflow-wrap: anywhere;
    cursor: pointer;
    min-height: var(--control-size);
  }
  :global(.resource-option[data-highlighted]) {
    background: var(--accent-soft);
    color: var(--accent);
  }
  @container (max-width:780px) {
    .route {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @container (max-width:520px) {
    .route {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
