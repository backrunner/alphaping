<script lang="ts">
  import Disclosure from "#lib/components/ui/disclosure.svelte";
  let { executor }: { executor: "cloudflare" | "agent" } = $props();
  let interval = $state(60);
  let failures = $state(3);
  let recoveries = $state(2);
</script>

<Disclosure variant="group">
  {#snippet label()}
    <span class="schedule">
      Schedule and confirmation <span>
        Every {interval ?? "—"} s · {failures ?? "—"} to fail · {recoveries ?? "—"} to recover
      </span>
    </span>{/snippet}
  <div class="fields three">
    <label>
      <span>Interval, seconds</span><input
        type="number"
        name="intervalSeconds"
        min={executor === "cloudflare" ? 60 : 5}
        max="86400"
        bind:value={interval}
        required
      />
    </label><label>
      <span>Timeout, ms</span><input
        type="number"
        name="timeoutMs"
        min="100"
        max="30000"
        value="5000"
        required
      />
    </label><label>
      <span>Retries</span><input
        type="number"
        name="retryCount"
        min="0"
        max="3"
        value="0"
        required
      />
    </label><label>
      <span>Failure count</span><input
        type="number"
        name="failureConfirmations"
        min="1"
        max="20"
        bind:value={failures}
        required
      />
    </label><label>
      <span>Recovery count</span><input
        type="number"
        name="recoveryConfirmations"
        min="1"
        max="20"
        bind:value={recoveries}
        required
      />
    </label>
    <label class="inline-check">
      <input type="checkbox" name="critical" checked /><span>Critical check</span>
    </label>
    <input type="hidden" name="critical" value="off" />
  </div>
</Disclosure>

<style>
  .schedule {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 4px 12px;
  }
  .schedule span {
    font-size: var(--text-xs);
    color: var(--text-muted);
    font-weight: 400;
    font-variant-numeric: tabular-nums;
  }
</style>
