<script lang="ts">
  import MachineName from "#lib/components/machines/machine-name.svelte";
  import type { Snippet } from "svelte";
  import type { PublicMachineStatusPage, PublicServiceStatusPage } from "@alphaping/db";
  import { ChevronRight } from "@lucide/svelte";
  import ProductAttribution from "#lib/components/layout/product-attribution.svelte";
  import PublicNavigation from "./public-navigation.svelte";
  import PublicSurface from "./public-surface.svelte";
  import PublicTime from "./public-time.svelte";
  import StatusLabel from "./status-label.svelte";

  let {
    data,
    children,
  }: {
    data: (PublicMachineStatusPage | PublicServiceStatusPage) & { home: string };
    children: Snippet;
  } = $props();
  const machine = $derived("machine" in data);
  const resource = $derived("machine" in data ? data.machine : data.service);
</script>

<PublicSurface appearance={data.dashboard.appearance} workspace={data.workspace.slug}>
  <main>
    <PublicNavigation
      workspace={data.workspace}
      home={data.home}
      title={data.dashboard.appearance?.title}
      logoUrl={data.dashboard.appearance?.logoUrl}
    />
    <nav aria-label="Breadcrumb">
      <a href={data.home}>Status overview</a>
      <ChevronRight size={14} />
      {#if machine}
        <a href={`/status/${data.workspace.slug}/machines`}>All machines</a>
      {:else}
        <a href={data.home + "#services-title"}>Services</a>
      {/if}
    </nav>
    <header>
      <div class="identity">
        <h1>
          {#if "machine" in data}<MachineName
              name={data.machine.name}
              flag={data.machine.flag}
            />{:else}{resource.name}{/if}
        </h1>
        <StatusLabel status={resource.state} />
      </div>
      {#if data.updatedAt !== null}
        <span>
          {machine ? "Last report" : "Last checked"}
          <PublicTime timestamp={data.updatedAt} />
        </span>
      {/if}
    </header>
    {#if resource.description}<p>{resource.description}</p>{/if}
    {@render children()}
    <footer><ProductAttribution /></footer>
  </main>
</PublicSurface>

<style>
  main {
    max-width: var(--content-narrow);
    margin: 0 auto;
    padding: 0 32px 40px;
  }
  header,
  nav,
  .identity {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
  }
  nav {
    gap: 6px;
    margin-top: 4px;
    font-size: var(--text-sm);
    color: var(--text-muted);
  }
  a {
    display: flex;
    align-items: center;
    min-height: 32px;
    text-decoration: none;
    color: inherit;
  }
  a:hover {
    color: var(--accent);
  }
  header {
    margin: 6px 0 0;
    justify-content: space-between;
    gap: 6px 16px;
  }
  .identity {
    min-width: 0;
    gap: 8px 14px;
  }
  h1 {
    font-size: 30px;
    letter-spacing: -0.035em;
    font-weight: 620;
    margin: 0;
    overflow-wrap: anywhere;
  }
  p,
  header > span {
    color: var(--text-muted);
    font-size: var(--text-sm);
    line-height: 1.6;
  }
  p {
    margin: 8px 0 0;
    max-width: 75ch;
    overflow-wrap: anywhere;
  }
  footer {
    margin-top: 28px;
    padding-top: 16px;
    border-top: 1px solid var(--border);
    font-size: var(--text-xs);
    color: var(--text-faint);
  }
  @media (max-width: 768px) {
    main {
      padding-inline: 24px;
    }
  }
  @media (max-width: 500px) {
    main {
      padding-inline: 18px;
    }
    h1 {
      font-size: 24px;
    }
    nav {
      margin-top: -8px;
    }
  }
</style>
