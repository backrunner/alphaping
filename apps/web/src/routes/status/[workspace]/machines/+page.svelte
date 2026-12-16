<script lang="ts">
  import { useDashboard } from "#lib/state/dashboard.svelte.ts";
  import PublicHead from "#lib/components/status/public-head.svelte";
  import ProductAttribution from "#lib/components/layout/product-attribution.svelte";
  import { publicStatusText } from "@alphaping/contracts";
  import { tick } from "svelte";
  import PublicSurface from "#lib/components/status/public-surface.svelte";
  import PublicNavigation from "#lib/components/status/public-navigation.svelte";
  import { page } from "$app/state";
  import { ArrowLeft, ChevronLeft, ChevronRight, Search } from "@lucide/svelte";
  import { SvelteURLSearchParams } from "svelte/reactivity";

  import MachineLayout from "#lib/components/status/machine-layout.svelte";
  import PublicMachineCard from "#lib/components/status/public-machine-card.svelte";
  import StatusLabel from "#lib/components/status/status-label.svelte";
  import PublicEmpty from "#lib/components/status/public-empty.svelte";
  import PublicMachineNoResults from "#lib/components/status/public-machine-no-results.svelte";
  import SelectField from "#lib/components/ui/select/select.svelte";
  import PublicTime from "#lib/components/status/public-time.svelte";
  import {
    machineHasIssue,
    usageScore,
    usageSorts,
    PUBLIC_MACHINE_PAGE_SIZE,
  } from "#lib/public-status-view.ts";

  let { data } = $props();
  useDashboard(() => data.workspace.slug, "public");
  const pageSize = PUBLIC_MACHINE_PAGE_SIZE;
  const statusFilters = [
    ["all", "All"],
    ["issues", "Issues"],
    ["healthy", "Healthy"],
    ["degraded", "Degraded"],
    ["down", "Fault"],
    ["offline", "Offline"],
    ["maintenance", "Maintenance"],
    ["unknown", "Unknown"],
  ] as const;
  const statusOptions = statusFilters.map(([value]) => value);
  const sortOptions = [
    "priority",
    "name",
    "recent",
    ...usageSorts.map((item) => item.value),
  ] as const;
  type StatusFilter = (typeof statusOptions)[number];
  type SortOption = (typeof sortOptions)[number];

  function selected<T extends string>(name: string, options: readonly T[], fallback: T): T {
    const value = page.url.searchParams.get(name);
    return options.includes(value as T) ? (value as T) : fallback;
  }

  async function submitFilters(): Promise<void> {
    // Bits UI updates its form value during the next Svelte DOM flush.
    await tick();
    document.querySelector<HTMLFormElement>(".filters")?.requestSubmit();
  }

  function filterParams() {
    const params = new SvelteURLSearchParams();
    if (queryValue) params.set("q", queryValue);
    if (status !== "all") params.set("status", status);
    if (sort !== "priority") params.set("sort", sort);
    return params;
  }

  function filterHref(name: string, value: string): string {
    const params = filterParams();
    if (value === "" || value === "all" || value === "priority") params.delete(name);
    else params.set(name, value);
    const query = params.toString();
    return `${page.url.pathname}${query ? `?${query}` : ""}`;
  }

  function paginationHref(value: number): string {
    const params = filterParams();
    if (value <= 1) params.delete("page");
    else params.set("page", String(value));
    const query = params.toString();
    return `${page.url.pathname}${query ? `?${query}` : ""}`;
  }

  const queryValue = $derived(publicStatusText(page.url.searchParams.get("q")?.trim() ?? ""));
  const query = $derived(queryValue.toLowerCase());
  const status = $derived(selected<StatusFilter>("status", statusOptions, "all"));
  const sort = $derived(selected<SortOption>("sort", sortOptions, "priority"));
  const filteredMachines = $derived.by(() => {
    const matches = data.machines.filter((machine) => {
      const matchesQuery = `${machine.name} ${machine.description}`.toLowerCase().includes(query);
      const matchesStatus =
        status === "issues"
          ? machineHasIssue(machine.state)
          : status === "all" || machine.state === status;
      return matchesQuery && matchesStatus;
    });
    return matches.toSorted((left, right) => {
      if (sort === "name") return left.name.localeCompare(right.name);
      if (sort === "recent") return (right.observedAt ?? 0) - (left.observedAt ?? 0);
      if (sort !== "priority") return usageScore(right, sort) - usageScore(left, sort);
      const priority = { down: 0, degraded: 1, offline: 2, unknown: 3, maintenance: 4, healthy: 5 };
      return priority[left.state] - priority[right.state] || left.name.localeCompare(right.name);
    });
  });
  const requestedPage = $derived(Number(page.url.searchParams.get("page") ?? "1"));
  const pageCount = $derived(Math.max(1, Math.ceil(filteredMachines.length / pageSize)));
  const currentPage = $derived(
    Number.isInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, pageCount) : 1,
  );
  const visibleMachines = $derived(
    filteredMachines.slice((currentPage - 1) * pageSize, currentPage * pageSize),
  );
  const stateCounts = $derived.by(() => {
    const counts: Record<string, number> = {};
    for (const machine of data.machines) {
      counts[machine.state] = (counts[machine.state] ?? 0) + 1;
      if (machineHasIssue(machine.state)) counts.issues = (counts.issues ?? 0) + 1;
    }
    return counts;
  });

  function countFor(state: string): number {
    return state === "all" ? data.machines.length : (stateCounts[state] ?? 0);
  }
</script>

<PublicHead seo={data.seo} />

<PublicSurface appearance={data.dashboard.appearance} workspace={data.workspace.slug}>
  <main class:empty={!data.machines.length}>
    <PublicNavigation
      home={data.home}
      workspace={data.workspace}
      title={data.dashboard.appearance?.title}
      logoUrl={data.dashboard.appearance?.logoUrl}
    />
    {#if data.machines.length}
      <header class="page-header">
        <div>
          <a class="back" href={data.home}>
            <ArrowLeft size={15} />Status overview
          </a>
          <div class="title-row">
            <h1>Machines</h1>
            <StatusLabel status={data.overallState} />
          </div>
        </div>
      </header>

      <nav class="summary" aria-label="Filter machines by status">
        {#each statusFilters as option}
          {#if option[0] === "all" || status === option[0] || countFor(option[0])}
            <a
              aria-current={status === option[0] ? "true" : undefined}
              href={filterHref("status", option[0])}
            >
              {option[1]}<strong>{countFor(option[0])}</strong>
            </a>
          {/if}
        {/each}
      </nav>

      <div class="toolbar">
        <form class="filters" method="GET">
          {#if status !== "all"}<input type="hidden" name="status" value={status} />{/if}
          <div class="search-field">
            <input
              type="search"
              name="q"
              value={queryValue}
              aria-label="Search machines"
              placeholder="Search machines"
            />
            <button
              class="search-submit"
              type="submit"
              aria-label="Search machines"
              title="Search machines"
            >
              <Search size={16} aria-hidden="true" />
            </button>
          </div>
          <div class="options">
            <SelectField
              portal={false}
              name="sort"
              label="Sort machines"
              value={sort}
              options={[
                { value: "priority", label: "Problems first" },
                { value: "name", label: "Name" },
                { value: "recent", label: "Last report" },
                ...usageSorts,
              ]}
              onvaluechange={submitFilters}
            /><MachineLayout />
          </div>
        </form>
        <span class="result-count">
          {#if pageCount > 1}{(currentPage - 1) * pageSize + 1}–{Math.min(
              currentPage * pageSize,
              filteredMachines.length,
            )} of
          {/if}
          {filteredMachines.length}
          {filteredMachines.length === 1 ? "machine" : "machines"}
        </span>
      </div>

      {#if filteredMachines.length > 0}
        <section class="machine-grid" aria-label="Published machines">
          {#each visibleMachines as machine (machine.slug)}
            <PublicMachineCard {machine} workspaceSlug={data.workspace.slug} />
          {/each}
        </section>
        {#if pageCount > 1}
          <nav class="pagination" aria-label="Published machine pages">
            {#if currentPage > 1}
              <a href={paginationHref(currentPage - 1)}><ChevronLeft size={14} />Previous</a>
            {:else}<span><ChevronLeft size={14} />Previous</span>{/if}
            <strong>Page {currentPage} of {pageCount}</strong>
            {#if currentPage < pageCount}
              <a href={paginationHref(currentPage + 1)}>Next<ChevronRight size={14} /></a>
            {:else}<span>Next<ChevronRight size={14} /></span>{/if}
          </nav>
        {/if}
      {:else}
        <PublicMachineNoResults
          hasSearch={!!query}
          hasStatus={status !== "all"}
          clear={sort === "priority" ? page.url.pathname : `${page.url.pathname}?sort=${sort}`}
        />
      {/if}
    {:else}
      <PublicEmpty
        title="No public machines yet"
        description="Machines will appear here once they’re published on this status page."
      >
        <a class="overview" href={data.home}>
          <ArrowLeft size={16} />Status overview
        </a>
      </PublicEmpty>
    {/if}

    <footer>
      {#if data.updatedAt !== null}<span>
          Updated <PublicTime timestamp={data.updatedAt} />
        </span>{/if}<ProductAttribution />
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
    justify-content: center;
    margin-top: 0;
    border: 0;
  }
  .overview {
    display: inline-flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
    padding: 0 18px;
    color: var(--accent-ink);
    background: var(--accent);
    border-radius: var(--radius-button);
    font-weight: 560;
    text-decoration: none;
  }
  .overview:hover {
    background: var(--accent-hover);
  }

  .page-header {
    padding-bottom: var(--space-5);
    border-bottom: 1px solid var(--border);
  }

  .back {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--text-muted);
    font-size: var(--text-sm);
    text-decoration: none;
  }

  .back:hover {
    color: var(--accent);
  }

  .title-row {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    margin-top: var(--space-4);
  }

  h1 {
    margin: 0;
    font-size: 28px;
    line-height: 1.2;
    font-weight: 610;
  }
  .summary {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin: 18px 0 4px;
  }
  .summary a {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 36px;
    padding: 0 12px;
    border-radius: var(--radius-control);
    font-size: var(--text-sm);
    color: var(--text-muted);
    text-decoration: none;
  }
  .summary a:hover {
    background: var(--surface-strong);
  }
  .summary a[aria-current] {
    color: var(--accent);
    background: var(--accent-soft);
    font-weight: 600;
  }
  .summary strong {
    font-family: var(--font-mono);
    font-size: 12px;
    font-weight: 550;
  }
  .toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-4) 0;
  }

  .filters {
    display: flex;
    min-width: 0;
    align-items: center;
    gap: var(--space-2);
    --control-size: 40px;
  }
  .options {
    display: flex;
    align-items: center;
    gap: 8px;
    justify-content: space-between;
  }
  .filters :global(.select-trigger) {
    width: auto;
  }

  .search-field {
    display: flex;
    width: min(360px, 44vw);
    min-width: 0;
    height: max(40px, var(--control-size));
    align-items: center;
    gap: var(--space-2);
    padding: 0 2px 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-control);
    color: var(--text-faint);
    background: var(--surface);
  }

  .search-field:focus-within {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent);
  }

  .search-field input {
    min-width: 0;
    flex: 1;
    border: 0;
    outline: 0;
    color: var(--text);
    background: transparent;
    font-size: var(--text-sm);
  }

  .search-field input::placeholder {
    color: var(--text-faint);
  }

  .search-submit {
    display: grid;
    width: 26px;
    height: 26px;
    flex: none;
    place-items: center;
    border: 0;
    border-radius: var(--radius-button);
    color: var(--text-muted);
    background: transparent;
    cursor: pointer;
  }

  .search-submit:hover {
    color: var(--accent);
    background: var(--surface-subtle);
  }

  .result-count {
    flex: none;
    color: var(--text-faint);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .machine-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
    gap: 16px;
  }

  .pagination {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    min-height: 32px;
    margin-top: var(--space-4);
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

  @media (max-width: 768px) {
    main {
      padding: 0 24px 32px;
    }
  }
  @media (max-width: 780px), (pointer: coarse) {
    .filters {
      --control-size: 44px;
    }
  }
  @media (max-width: 740px) {
    .summary a {
      padding: 0 9px;
    }
    .toolbar {
      align-items: stretch;
      flex-direction: column;
    }

    .filters {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      width: 100%;
    }

    .search-field {
      width: 100%;
    }

    .result-count {
      text-align: right;
    }
  }

  @media (max-width: 480px) {
    main {
      padding: 0 18px 28px;
    }
  }

  :global([data-density="compact"]) .machine-grid {
    gap: 10px;
  }
  @media (min-width: 800px) {
    :global([data-density="compact"]) .machine-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
