<script lang="ts">
  import { page } from "$app/state";
  import Heading from "#lib/components/admin/page-heading.svelte";
  import SectionLinks from "#lib/components/admin/section-links.svelte";
  import PublicAccessTable from "#lib/components/admin/public-access-table.svelte";
  import RetentionSettingsForm from "#lib/components/admin/retention-settings-form.svelte";
  import WorkspaceDangerZone from "#lib/components/admin/workspace-danger-zone.svelte";

  let { data, form } = $props();
  const retention = $derived(
    page.url.searchParams.get("view") === "retention" ||
      form?.kind === "retention" ||
      form?.kind === "workspaceDelete",
  );
</script>

<svelte:head><title>Data & visibility · AlphaPing</title></svelte:head>

<main class="settings-page">
  <Heading
    title="Data & visibility"
    description="Control what visitors can see and how long the workspace keeps its data."
  />
  <SectionLinks
    label="Data settings"
    links={[
      { href: page.url.pathname, name: "Public access", active: !retention },
      { href: "?view=retention", name: "Retention & recovery", active: retention },
    ]}
  />
  {#if form?.message}<p class="notice" role="alert">{form.message}</p>{/if}
  {#if !retention}
    <PublicAccessTable
      workspace={data.workspace}
      visibility={data.settings.dashboardVisibility}
      resources={data.settings.resources}
      resourcePagination={data.settings.resourcePagination}
    />
  {:else}
    <RetentionSettingsForm
      retention={data.settings.retention}
      storageCounts={data.settings.storageCounts}
      estimatedStorageCapped={data.settings.estimatedStorageCapped}
    />
    <WorkspaceDangerZone name={data.shell.workspace.name} slug={data.workspace} />
  {/if}
</main>
