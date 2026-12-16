<script lang="ts">
  import { validity } from "#lib/components/ui/validity.ts";
  import {
    billingCycles,
    emptyBilling,
    nextRenewal,
    trafficDirections,
    trafficUnits,
    type MachineBilling,
  } from "@alphaping/contracts";
  import SelectField from "#lib/components/ui/select/select.svelte";

  let { billing = null }: { billing?: MachineBilling | null } = $props();
  const initial = $derived(billing ?? emptyBilling);
  let price = $derived(initial.price);
  let currency = $derived(initial.currency);
  let resetDay = $derived(initial.resetDay);
  let unit = $derived(initial.trafficUnit);
  let direction = $derived(initial.trafficDirection);
  let cycle = $derived(initial.cycle);
  let date = $derived(initial.renewalDate);
  let anchorDay = $derived(initial.renewalAnchorDay);
  let limit = $derived(initial.trafficLimit);
  let reset = $derived(initial.trafficReset);
  const next = $derived(nextRenewal(date, cycle, anchorDay));
  const needsCycle = $derived(
    !!limit && reset === "cycle" && (!date || cycle === "once" || cycle === "unset"),
  );
  const hintId = $props.id();
  const limitError = $derived(
    limit && (Number(limit) <= 0 || Number(limit) * trafficUnits[unit] > Number.MAX_SAFE_INTEGER)
      ? `Enter a positive limit up to ${Math.floor((Number.MAX_SAFE_INTEGER / trafficUnits[unit]) * 1000) / 1000} ${unit}.`
      : "",
  );
  const cycleError = $derived(
    needsCycle ? "Choose a recurring billing cycle and a renewal date." : "",
  );
  const currencies = [
    ...new Set([
      "USD",
      "CNY",
      "EUR",
      "GBP",
      "HKD",
      "JPY",
      "SGD",
      ...Intl.supportedValuesOf("currency"),
    ]),
  ];
  const options = (labels: Record<string, string>) =>
    Object.entries(labels).map(([value, label]) => ({ value, label }));
</script>

<div class="fields two">
  <label>
    Price per cycle
    <input
      type="text"
      inputmode="decimal"
      name="price"
      maxlength="17"
      pattern={"[0-9]{1,12}([.][0-9]{1,4})?"}
      title="Up to 12 digits and 4 decimal places"
      bind:value={price}
      placeholder="Not set"
    />
  </label>
  <label>
    Currency
    <SelectField
      name="currency"
      label="Currency"
      bind:value={currency}
      options={currencies.map((value) => ({ value, label: value }))}
    />
  </label>
  <div class="choice">
    Billing cycle
    <SelectField
      name="cycle"
      label="Billing cycle"
      value={cycle}
      options={options(billingCycles)}
      onvaluechange={(value) => (cycle = value as MachineBilling["cycle"])}
    />
  </div>
  <label>
    Next renewal
    <input
      name="renewalDate"
      type="date"
      min="1000-01-01"
      max="9999-12-31"
      bind:value={date}
      oninput={(event) => (anchorDay = Number(event.currentTarget.value.slice(8)))}
      required={!!limit && reset === "cycle"}
    />
  </label>
</div>
<input type="hidden" name="renewalAnchorDay" value={anchorDay} />
{#if billing && next}
  <button
    type="button"
    class="advance"
    onclick={() => {
      if (next) date = next;
    }}
  >
    Advance renewal to {next}
  </button>
{/if}
<div class="fields two">
  <label>
    Traffic limit
    <input
      type="text"
      name="trafficLimit"
      inputmode="decimal"
      maxlength="11"
      pattern={"[0-9]{1,7}([.][0-9]{1,3})?"}
      title="A positive amount with up to 3 decimal places"
      bind:value={limit}
      use:validity={limitError || cycleError}
      aria-invalid={!!limitError || needsCycle}
      aria-describedby={limit ? hintId : undefined}
      placeholder="No limit"
    />
  </label>
  <div class="choice">
    Unit
    <SelectField
      name="trafficUnit"
      label="Traffic unit"
      value={unit}
      onvaluechange={(value) => (unit = value as MachineBilling["trafficUnit"])}
      options={Object.keys(trafficUnits).map((value) => ({ value, label: value }))}
    />
  </div>
</div>
{#if limit}
  <div class="fields" class:three={reset === "monthly"} class:two={reset === "cycle"}>
    <div class="choice">
      Count
      <SelectField
        name="trafficDirection"
        label="Count traffic"
        value={direction}
        options={options(trafficDirections)}
        onvaluechange={(value) => (direction = value as MachineBilling["trafficDirection"])}
      />
    </div>
    <div class="choice">
      Reset
      <SelectField
        name="trafficReset"
        label="Traffic reset"
        value={reset}
        options={[
          { value: "monthly", label: "Monthly" },
          { value: "cycle", label: "Billing cycle" },
        ]}
        onvaluechange={(value) => (reset = value as MachineBilling["trafficReset"])}
      />
    </div>
    {#if reset === "monthly"}
      <label>
        Day of month
        <input name="resetDay" type="number" min="1" max="31" required bind:value={resetDay} />
      </label>
    {/if}
  </div>
  <p class="hint" id={hintId} class:invalid={needsCycle || !!limitError} aria-live="polite">
    {#if limitError || cycleError}{limitError || cycleError}
    {:else if reset === "cycle"}Traffic resets at 00:00 UTC each cycle, based on the renewal date.
    {:else}Traffic resets at 00:00 UTC. Shorter months use their last day.{/if}
  </p>
{/if}

<style>
  .choice {
    display: grid;
    align-content: start;
    gap: 6px;
    font-size: 13px;
    font-weight: 550;
    line-height: 20px;
    min-width: 0;
  }
  .advance {
    justify-self: end;
    border: none;
    padding: 0;
    cursor: pointer;
    background: transparent;
    color: var(--accent);
    font: inherit;
    font-size: var(--text-sm);
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  @media (pointer: coarse) {
    .advance {
      min-height: 44px;
    }
  }
</style>
