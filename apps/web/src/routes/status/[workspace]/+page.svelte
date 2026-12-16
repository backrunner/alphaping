<script lang="ts">
  import { useDashboard } from "#lib/state/dashboard.svelte.ts";
  import PublicHead from "#lib/components/status/public-head.svelte";
  import ProductAttribution from "#lib/components/layout/product-attribution.svelte";
  import { ArrowUp } from "@lucide/svelte";

  import PublicSurface from "#lib/components/status/public-surface.svelte";
  import PublicNavigation from "#lib/components/status/public-navigation.svelte";
  import PublicAnnouncements from "#lib/components/status/public-announcements.svelte";
  import PublicIncidentList from "#lib/components/status/public-incident-list.svelte";
  import PublicMachineList from "#lib/components/status/public-machine-list.svelte";
  import PublicServiceList from "#lib/components/status/public-service-list.svelte";
  import PublicStatusHeader from "#lib/components/status/public-status-header.svelte";
  import { splitPublicIncidents } from "#lib/public-status-view.ts";

  let { data } = $props();
  useDashboard(() => data.workspace.slug, "public", "visible");
  const empty = $derived(!data.machines.length && !data.servicePagination.total);
  const incidents = $derived(splitPublicIncidents(data.incidents));

  function backToTop(event: MouseEvent) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    document.getElementById("overview")?.focus({ preventScroll: true });
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduced ? "instant" : "smooth" });
  }
</script>

<PublicHead seo={data.seo} />

<PublicSurface appearance={data.dashboard.appearance}>
  <main
    id="overview"
    tabindex="-1"
    class:empty={empty && !data.announcements.length && !data.incidents.length}
  >
    <PublicNavigation
      home={data.home}
      workspace={data.workspace}
      title={data.dashboard.appearance?.title}
      logoUrl={data.dashboard.appearance?.logoUrl}
      showRefresh={!empty}
      updatedAt={data.stale ? null : data.updatedAt}
    />
    <PublicStatusHeader {data} {empty} />
    <PublicIncidentList incidents={incidents.active} />
    <PublicAnnouncements announcements={data.announcements} />
    {#if data.machines.length}
      {#key data.workspace.slug}
        <PublicMachineList machines={data.machines} workspaceSlug={data.workspace.slug} />
      {/key}
    {/if}
    {#if data.servicePagination.total}
      <PublicServiceList
        stale={data.stale}
        services={data.services}
        pagination={data.servicePagination}
        workspaceSlug={data.workspace.slug}
      />
    {/if}
    <PublicIncidentList incidents={incidents.resolved} resolved />
    <footer>
      <ProductAttribution />
      {#if data.machines.length || data.services.length}
        <a href="#overview" onclick={backToTop}>Back to top <ArrowUp size={14} /></a>
      {/if}
    </footer>
  </main>
</PublicSurface>

<style>
  main {
    max-width: var(--content-narrow);
    margin: 0 auto;
    padding: 0 32px 40px;
  }

  main.empty {
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
  }
  .empty footer {
    margin-top: 0;
    justify-content: center;
    border: 0;
  }
  footer {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-1) var(--space-3);
    margin-top: var(--space-8);
    padding-top: var(--space-3);
    border-top: 1px solid var(--border);
    color: var(--text-faint);
    font-size: var(--text-xs);
  }

  footer a {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: var(--control-size);
    color: var(--text-muted);
    text-decoration: none;
  }

  footer a:hover {
    color: var(--accent);
  }

  @media (max-width: 768px) {
    main {
      padding: 0 24px 32px;
    }
  }

  @media (max-width: 480px) {
    main {
      padding: 0 18px 28px;
    }
  }
</style>
