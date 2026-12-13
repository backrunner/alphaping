<script lang="ts">
  let access = $state("private");
</script>

<div class="periods">
  <label class="field">
    <span>Raw retention</span>
    <select name="rawDays">
      <option value="7">7 days</option><option value="14">14 days</option><option value="30">
        30 days
      </option>
    </select>
  </label>
  <label class="field">
    <span>Sampling interval</span>
    <select name="defaultSamplingIntervalSeconds">
      {#each [5, 10, 15, 30, 60] as seconds}
        <option value={String(seconds)} selected={seconds === 10}>{seconds} seconds</option>
      {/each}
    </select>
  </label>
</div>
<div class="field">
  <label for="dashboard-access">Dashboard access</label>
  <select
    name="dashboardVisibility"
    id="dashboard-access"
    bind:value={access}
    aria-describedby="access-help"
  >
    <option value="private">Private</option>
    <option value="authenticated">Authenticated</option>
    <option value="public">Public status page</option>
  </select>
  <span class="hint" id="access-help">
    {access === "private"
      ? "Only workspace members can access the dashboard."
      : access === "authenticated"
        ? "Signed-in users need permission to view resources."
        : "Visitors can see resources you explicitly make public."}
  </span>
</div>

<style>
  .periods {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }
  @media (max-width: 369px) {
    .periods {
      grid-template-columns: minmax(0, 1fr);
      gap: 16px;
    }
  }
</style>
