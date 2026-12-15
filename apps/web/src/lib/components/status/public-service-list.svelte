<script lang="ts">
  import { navigating, page } from "$app/state";
  import { ArrowUpRight, ChevronLeft, ChevronRight, History } from "@lucide/svelte";
  import { SvelteURLSearchParams } from "svelte/reactivity";

  import StatusCapsules from "#lib/components/status/status-capsules.svelte";
  import StatusLabel from "#lib/components/status/status-label.svelte";
  import type { PublicStatusView } from "#lib/public-status-view.ts";
  import PublicTime from "./public-time.svelte";

  let {
    services,
    pagination,
    workspaceSlug,
    stale,
  }: {
    services: PublicStatusView["services"];
    pagination: PublicStatusView["servicePagination"];
    workspaceSlug: string;
    stale: boolean;
  } = $props();

  const loading = $derived(
    navigating.to?.url.pathname === page.url.pathname &&
      navigating.to.url.searchParams.get("servicePage") !==
        page.url.searchParams.get("servicePage"),
  );

  function paginationHref(value: number): string {
    const params = new SvelteURLSearchParams();
    if (value <= 1) params.delete("servicePage");
    else params.set("servicePage", String(value));
    const query = params.toString();
    return `${page.url.pathname}${query ? `?${query}` : ""}#services-title`;
  }
</script>

<section aria-labelledby="services-title">
  <header>
    <h2 id="services-title">Services <span>{pagination.total}</span></h2>
    <span class="period"><History size={14} />24-hour uptime</span>
  </header>
  <div class="service-list" aria-busy={loading}>
    {#each services as service (service.slug)}
      <article class="service">
        <div class="identity">
          <a href={`/status/${workspaceSlug}/services/${service.slug}`}>
            {service.name}<ArrowUpRight size={15} />
          </a>
          {#if service.description}<p>{service.description}</p>{/if}
        </div>
        <div class="state"><StatusLabel status={service.state} /></div>
        <div class="history">
          <StatusCapsules
            bucketMinutes={30}
            buckets={service.timeline}
            label={`${service.name} availability over 24 hours`}
          />
          <div class="track-label">
            <span>24h ago</span><span>{stale ? "Snapshot" : "Now"}</span>
          </div>
        </div>
        <div class="service-metrics">
          {#if service.availability24hPermille === null}
            <span>No history</span>
          {:else}
            <strong title="Uptime over the last 24 hours">
              {(service.availability24hPermille / 10).toFixed(1)}%
            </strong>
          {/if}
          <span>
            {#if service.lastCheckedAt === null}
              Not checked yet
            {:else}
              Checked <PublicTime timestamp={service.lastCheckedAt} />
            {/if}
          </span>
        </div>
      </article>
    {/each}
  </div>
  {#if pagination.pageCount > 1}
    <nav class="pagination" aria-label="Published service pages">
      {#if pagination.page > 1}
        <a href={paginationHref(pagination.page - 1)}><ChevronLeft size={13} />Previous</a>
      {:else}<span><ChevronLeft size={13} />Previous</span>{/if}
      <strong role="status">
        {loading ? "Loading…" : `Page ${pagination.page} of ${pagination.pageCount}`}
      </strong>
      {#if pagination.page < pagination.pageCount}
        <a href={paginationHref(pagination.page + 1)}>Next<ChevronRight size={13} /></a>
      {:else}<span>Next<ChevronRight size={13} /></span>{/if}
    </nav>
  {/if}
</section>

<style>
  section {
    margin-top: var(--space-8);
  }

  header,
  h2,
  .period,
  .track-label {
    display: flex;
    align-items: center;
  }
  header {
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 16px;
  }
  h2 {
    margin: 0;
    gap: 10px;
    font-size: 22px;
    font-weight: 600;
    scroll-margin-top: 24px;
  }
  h2 span {
    color: var(--text-faint);
    font-family: var(--font-mono);
    font-size: 14px;
    font-weight: 500;
  }
  .period,
  .track-label,
  .service-metrics span,
  p {
    color: var(--text-muted);
    font-size: var(--text-xs);
  }
  .period {
    gap: 6px;
  }
  .service-list {
    padding: 0 24px;
    border: 1px solid var(--border);
    border-radius: var(--radius-panel);
    background: var(--surface);
    box-shadow: var(--shadow-card);
  }
  .service {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 120px minmax(0, 1.8fr) 116px;
    align-items: center;
    gap: 24px;
    padding: 22px 0;
  }
  .service + .service {
    border-top: 1px solid var(--border);
  }
  .identity a {
    color: var(--text);
    text-decoration: none;
    font-size: 16px;
    font-weight: 580;
    overflow-wrap: anywhere;
  }
  .identity a :global(svg) {
    margin-left: 5px;
    vertical-align: -1px;
    color: var(--text-faint);
  }
  .identity a:hover,
  .identity a:hover :global(svg) {
    color: var(--accent);
  }
  p {
    margin: 4px 0 0;
    line-height: 1.5;
  }
  .history {
    min-width: 0;
  }
  .track-label {
    margin-top: 6px;
    justify-content: space-between;
    color: var(--text-faint);
  }
  .service-metrics {
    display: grid;
    gap: 4px;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .service-metrics strong {
    font-size: 17px;
    font-weight: 550;
    font-family: var(--font-mono);
  }
  :global([data-density="compact"]) .service {
    padding: 14px 0;
  }
  @media (max-width: 1000px) {
    .service {
      gap: 12px;
      grid-template-columns: minmax(0, 1fr) 116px minmax(0, 1.5fr) 106px;
    }
    .service-list {
      padding: 0 16px;
    }
  }
  @media (max-width: 780px), (pointer: coarse) {
    .identity a {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
    }
    .identity a :global(svg) {
      flex: none;
    }
    p {
      margin-top: -5px;
    }
    .track-label {
      margin-top: 0;
    }
  }
  @media (max-width: 740px) {
    .service {
      grid-template-columns: minmax(0, 1fr) auto;
      padding: 12px 0 18px;
      gap: 4px 12px;
    }
    .state {
      align-self: start;
      padding-top: 11px;
    }
    .service-metrics,
    .history {
      grid-column: 1 / -1;
    }
    .service-metrics {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .service-metrics strong {
      font-size: 14px;
    }
    .track-label {
      display: none;
    }
  }
  .pagination {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    min-height: 32px;
    margin-top: var(--space-3);
    color: var(--text-faint);
    font-size: var(--text-xs);
  }

  .pagination a,
  .pagination span {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
  }

  .pagination a {
    color: var(--accent);
    text-decoration: none;
  }

  .pagination a:last-child,
  .pagination span:last-child {
    justify-self: end;
  }

  .pagination strong {
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-weight: 500;
  }
</style>
