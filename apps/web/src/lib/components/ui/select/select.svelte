<script lang="ts">
  import { Check, ChevronDown } from "@lucide/svelte";
  import { onMount, tick, untrack } from "svelte";
  import { Select } from "bits-ui";

  export interface SelectOption {
    value: string;
    label: string;
    disabled?: boolean;
  }

  let {
    name,
    value = $bindable(),
    id,
    describedBy,
    progressive = false,
    options,
    label,
    placeholder = "Select an option",
    required = false,
    disabled = false,
    portal = true,
    class: className = "",
    onvaluechange,
  }: {
    name?: string;
    value: string;
    id?: string;
    describedBy?: string;
    progressive?: boolean;
    options: readonly SelectOption[];
    label: string;
    placeholder?: string;
    required?: boolean;
    disabled?: boolean;
    portal?: boolean;
    class?: string;
    onvaluechange?: (value: string) => void;
  } = $props();
  const selectId = $props.id();

  let mounted = $state(false);
  let trigger = $state<HTMLButtonElement | null>(null);
  const selected = $derived(options.find((option) => option.value === value));
  onMount(() => {
    mounted = true;
  });

  $effect(() => {
    const initial = untrack(() => value);
    const form = trigger?.form;
    function reset() {
      if (options.some((option) => option.value === initial && option.disabled)) return;
      value = initial;
    }
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  });

  function handleValueChange(nextValue: string): void {
    onvaluechange?.(nextValue);
    // Let form listeners see the updated submission value.
    void tick().then(() => {
      trigger?.dispatchEvent(new Event("input", { bubbles: true }));
      trigger?.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }
</script>

{#if progressive && !mounted}
  <!-- Preserve setup when scripting is unavailable. -->
  <!-- eslint-disable-next-line no-restricted-syntax -->
  <select
    {id}
    {name}
    bind:value
    {disabled}
    {required}
    aria-label={label}
    aria-describedby={describedBy}
  >
    {#each options as option (option.value)}
      <option value={option.value} disabled={option.disabled}>{option.label}</option>
    {/each}
  </select>
{:else}
  <Select.Root
    type="single"
    {...name === undefined ? {} : { name }}
    bind:value
    items={options.map((option) => ({ ...option }))}
    {required}
    {disabled}
    onValueChange={handleValueChange}
  >
    <Select.Trigger
      class={`select-trigger ${className}`}
      bind:ref={trigger}
      id={id ?? selectId}
      aria-describedby={describedBy}
      title={selected?.label ?? placeholder}
      aria-required={required}
      role="combobox"
      aria-label={label}
      aria-controls={`${selectId}-options`}
    >
      <span class="select-label">{selected?.label ?? placeholder}</span>
      <ChevronDown class="select-chevron" size={15} aria-hidden="true" />
    </Select.Trigger>
    <Select.Portal disabled={!portal}>
      <Select.Content
        id={`${selectId}-options`}
        class="select-content"
        aria-label={label}
        sideOffset={5}
        collisionPadding={12}
        align="start"
      >
        <Select.Viewport class="select-viewport">
          {#each options as option (option.value)}
            <Select.Item
              class="select-item"
              value={option.value}
              label={option.label}
              aria-disabled={option.disabled ?? false}
              {...option.disabled === undefined ? {} : { disabled: option.disabled }}
            >
              <span>{option.label}</span>
              <Check class="select-indicator" size={14} aria-hidden="true" />
            </Select.Item>
          {/each}
        </Select.Viewport>
      </Select.Content>
    </Select.Portal>
  </Select.Root>
{/if}

<style>
  :global(.select-trigger) {
    display: inline-flex;
    width: 100%;
    min-width: 0;
    height: var(--select-height, var(--control-size));
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    padding: 0 10px;
    border: 1px solid var(--field-border);
    border-radius: var(--radius-control);
    color: var(--text);
    background: var(--surface);
    box-shadow: 0 1px 2px rgb(16 24 40 / 0.04);
    font: inherit;
    font-size: var(--select-font-size, 14px);
    font-weight: 400;
    text-align: start;
    line-height: 1.4;
    cursor: pointer;
    transition:
      border-color 120ms ease,
      box-shadow 120ms ease,
      background-color 120ms ease;
  }

  .select-label {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  :global(.select-trigger:where(:not(:disabled)):hover) {
    border-color: var(--border-strong);
    background: var(--surface-subtle);
  }

  @media (forced-colors: none) {
    :global(.select-trigger:focus-visible) {
      outline: none;
    }
  }
  :global(.select-trigger:focus-visible),
  :global(.select-trigger[data-state="open"]) {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent);
  }

  :global(.select-trigger[data-placeholder]) {
    color: var(--text-muted);
  }

  :global(.select-trigger:disabled) {
    cursor: not-allowed;
    opacity: 0.55;
  }

  :global(.select-chevron) {
    flex: none;
    color: var(--text-muted);
    transition: rotate 120ms ease;
  }

  :global(.select-trigger[data-state="open"] .select-chevron) {
    rotate: 180deg;
    color: var(--accent);
  }

  :global(.select-content) {
    z-index: var(--z-dropdown);
    width: max-content;
    min-width: min(calc(100vw - 24px), max(156px, var(--bits-select-anchor-width)));
    max-width: min(calc(100vw - 24px), max(360px, var(--bits-select-anchor-width)));
    max-height: min(320px, var(--bits-select-content-available-height, 320px));
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: var(--radius-card);
    background: var(--surface);
    box-shadow: var(--shadow-popover);
  }

  :global(.select-viewport) {
    max-height: min(318px, calc(var(--bits-select-content-available-height, 320px) - 2px));
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: var(--space-1);
  }

  :global(.select-item) {
    display: flex;
    min-height: var(--control-size);
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-1) var(--space-2);
    border-radius: var(--radius-button);
    color: var(--text);
    line-height: 1.4;
    overflow-wrap: anywhere;
    font-size: 14px;
    outline: none;
    cursor: pointer;
  }

  :global(.select-item[data-highlighted]) {
    color: var(--text);
    background: var(--surface-subtle);
  }

  :global(.select-item[data-selected]) {
    color: var(--text);
    font-weight: 550;
    background: var(--accent-soft);
  }

  :global(.select-item[data-selected][data-highlighted]) {
    background: color-mix(in srgb, var(--accent) 16%, var(--surface));
  }

  :global(.select-item[data-disabled]) {
    cursor: not-allowed;
    opacity: 0.45;
  }

  :global(.select-indicator) {
    display: grid;
    flex: none;
    place-items: center;
    color: var(--accent);
    visibility: hidden;
  }

  :global(.select-item[data-selected] .select-indicator) {
    visibility: visible;
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.select-trigger),
    :global(.select-chevron) {
      transition: none;
    }
  }
</style>
