<script lang="ts">
  import { billingCycles, billingDayMs, type MachineBilling } from "@alphaping/contracts";
  import { CalendarDays, Gauge } from "@lucide/svelte";
  let { billing }: { billing: MachineBilling } = $props();
  const days = $derived(
    Math.floor(Date.parse(billing.renewalDate) / billingDayMs) -
      Math.floor(Date.now() / billingDayMs),
  );
</script>

<div class="billing">
  {#if billing.price || billing.cycle !== "unset"}
    <span class="price">
      {#if billing.price}<strong>{billing.currency} {billing.price}</strong>{/if}
      {#if billing.cycle !== "unset"}{billingCycles[billing.cycle]}{/if}
    </span>
  {/if}
  {#if billing.renewalDate}
    <span class:soon={days >= 0 && days <= 7} class:late={days < 0}>
      <CalendarDays size={14} aria-hidden="true" />
      <time datetime={billing.renewalDate}>{billing.renewalDate}</time>
      {#if days < 0}Overdue
      {:else if days === 0}Due today
      {:else if days <= 7}Due in {days}{days === 1 ? " day" : " days"}
      {:else}Renewal{/if}
    </span>
  {/if}
  {#if billing.trafficLimit}
    <span>
      <Gauge size={14} aria-hidden="true" />{billing.trafficLimit}
      {billing.trafficUnit} limit
    </span>
  {/if}
</div>

<style>
  .billing,
  span {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    font-variant-numeric: tabular-nums;
  }
  .billing {
    gap: 6px 16px;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
  span {
    gap: 5px;
  }
  strong {
    color: var(--text);
    font-weight: 600;
  }
  .late {
    color: var(--status-down);
    font-weight: 600;
  }
  .soon {
    color: var(--status-degraded);
    font-weight: 600;
  }
</style>
