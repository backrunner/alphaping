<script lang="ts">
  import SelectField from "#lib/components/ui/select/select.svelte";
  let access = $state("private");
</script>

<div class="periods">
  <label class="field">
    <span>Raw retention</span>
    <SelectField
      name="rawDays"
      label="Raw retention"
      value="7"
      progressive
      options={[
        { value: "7", label: "7 days" },
        { value: "14", label: "14 days" },
        { value: "30", label: "30 days" },
      ]}
    />
  </label>
  <label class="field">
    <span>Sampling interval</span>
    <SelectField
      name="defaultSamplingIntervalSeconds"
      label="Sampling interval"
      value="10"
      progressive
      options={[5, 10, 15, 30, 60].map((seconds) => ({
        value: String(seconds),
        label: `${seconds} seconds`,
      }))}
    />
  </label>
</div>
<div class="field">
  <label for="dashboard-access">Dashboard access</label>
  <SelectField
    name="dashboardVisibility"
    label="Dashboard access"
    bind:value={access}
    id="dashboard-access"
    describedBy="access-help"
    progressive
    options={[
      { value: "private", label: "Private" },
      { value: "authenticated", label: "Authenticated" },
      { value: "public", label: "Public status page" },
    ]}
  />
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
