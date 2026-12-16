<script lang="ts">
  import { dashboardContext } from "#lib/state/dashboard.svelte.ts";
  import LiveLabel from "#lib/components/dashboard/live-label.svelte";
  const live = dashboardContext();
  import PublicRefresh from "./public-refresh.svelte";
  import PublicTime from "./public-time.svelte";
  import SiteLogo from "#lib/components/layout/site-logo.svelte";
  import AppearancePicker from "#lib/components/layout/appearance-picker.svelte";
  let {
    home,
    workspace,
    title = "",
    logoUrl = "",
    updatedAt,
    showRefresh = true,
  }: {
    home: string;
    workspace: { name: string; slug: string };
    title?: string | undefined;
    showRefresh?: boolean;
    updatedAt?: number | null;
    logoUrl?: string | undefined;
  } = $props();
</script>

<nav class="public-nav" aria-label="Status navigation">
  <a class="brand" href={home}>
    <SiteLogo {logoUrl} size={36} />
    <span>{title || workspace.name}</span>
  </a>
  <div class="nav-actions">
    <LiveLabel active={live?.live} />
    {#if updatedAt != null}
      <span class="freshness">Updated <PublicTime timestamp={updatedAt} /></span>
    {/if}
    {#if showRefresh}<PublicRefresh />{/if}
    <AppearancePicker />
  </div>
</nav>

<style>
  .public-nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    padding: 18px 0;
  }
  .brand {
    display: flex;
    align-items: center;
    min-width: 0;
    gap: 12px;
    color: var(--text);
    text-decoration: none;
    font-size: 18px;
    font-weight: 620;
  }
  .brand > span:last-child {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .nav-actions {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: none;
  }
  .freshness {
    margin-right: 6px;
    font-size: var(--text-sm);
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 560px) {
    .public-nav {
      padding: 14px 0;
      gap: 12px;
    }
    .brand {
      font-size: 15px;
      gap: 10px;
    }
    .freshness {
      display: none;
    }
  }
</style>
