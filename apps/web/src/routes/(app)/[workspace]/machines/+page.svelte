<script lang="ts">
  import LiveLabel from "#lib/components/dashboard/live-label.svelte";
  import { useDashboard } from "#lib/state/dashboard.svelte.ts";
  import { page } from "$app/state";
  import { billingDayMs, isoDay } from "@alphaping/contracts";
  import {
    ChevronLeft,
    ChevronRight,
    Plus,
    Search,
    Server,
    SlidersHorizontal,
  } from "@lucide/svelte";
  import { SvelteURLSearchParams } from "svelte/reactivity";

  import ResourcePages from "#lib/components/ui/resource-pages.svelte";
  import MachineCard from "#lib/components/machines/machine-card.svelte";
  import Button from "#lib/components/ui/button/button.svelte";
  import EmptyState from "#lib/components/ui/empty-state/empty-state.svelte";
  import SelectField from "#lib/components/ui/select/select.svelte";

  let { data } = $props();
  const live = useDashboard(() => data.workspace.slug, "member");
  const pageSize = 60;
  let filtersOpen = $state(false);
  const statusOptions = ["all", "online", "impaired", "offline", "unknown"] as const;
  const statusFilters = [
    ["all", "All"],
    ["online", "Online"],
    ["impaired", "Impaired"],
    ["offline", "Offline"],
    ["unknown", "Unknown"],
  ] as const;
  const sortOptions = ["priority", "name", "download", "upload", "recent", "renewal"] as const;
  const hasRenewals = $derived(data.machines.some((machine) => machine.billing?.renewalDate));
  type StatusFilter = (typeof statusOptions)[number];
  type SortOption = (typeof sortOptions)[number];

  function selected<T extends string>(name: string, options: readonly T[], fallback: T): T {
    const value = page.url.searchParams.get(name);
    return options.includes(value as T) ? (value as T) : fallback;
  }

  function labelTokens(machine: (typeof data.machines)[number]): string[] {
    return Object.entries(machine.labels).map(([key, value]) => `${key}=${value}`);
  }

  function statePriority(state: (typeof data.machines)[number]["state"]): number {
    return { down: 0, degraded: 1, offline: 2, unknown: 3, maintenance: 4, healthy: 5 }[state];
  }

  function filterHref(name: string, value: string): string {
    const params = new SvelteURLSearchParams(page.url.searchParams.toString());
    if (value === "" || value === "all" || value === "priority") params.delete(name);
    else params.set(name, value);
    params.delete("page");
    const query = params.toString();
    return `${page.url.pathname}${query ? `?${query}` : ""}`;
  }

  function paginationHref(value: number): string {
    const params = new SvelteURLSearchParams(page.url.searchParams.toString());
    if (value <= 1) params.delete("page");
    else params.set("page", String(value));
    const query = params.toString();
    return `${page.url.pathname}${query ? `?${query}` : ""}`;
  }

  const queryValue = $derived(page.url.searchParams.get("q")?.trim() ?? "");
  let draftQuery = $derived(queryValue);
  const grouped = $derived(!!(data.pagination.previousCursor || data.pagination.nextCursor));
  const status = $derived(selected<StatusFilter>("status", statusOptions, "all"));
  const platform = $derived(page.url.searchParams.get("platform") ?? "");
  const version = $derived(page.url.searchParams.get("version") ?? "");
  const tag = $derived(page.url.searchParams.get("tag") ?? "");
  const container = $derived(page.url.searchParams.get("container") ?? "");
  const sort = $derived(selected<SortOption>("sort", sortOptions, "priority"));
  const activeFilterCount = $derived(
    [platform, version, tag, container].filter(Boolean).length + (sort !== "priority" ? 1 : 0),
  );
  const platformOptions = $derived(
    [
      ...new Set(data.machines.flatMap((machine) => (machine.platform ? [machine.platform] : []))),
    ].sort(),
  );
  const versionOptions = $derived(
    [
      ...new Set(
        data.machines.flatMap((machine) => (machine.agentVersion ? [machine.agentVersion] : [])),
      ),
    ].sort(),
  );
  const tagOptions = $derived([...new Set(data.machines.flatMap(labelTokens))].sort());
  const filteredMachines = $derived.by(() => {
    const matches = data.machines.filter((machine) => {
      const matchesStatus =
        status === "all" ||
        (status === "online" && machine.state === "healthy") ||
        (status === "impaired" && (machine.state === "degraded" || machine.state === "down")) ||
        (status === "offline" && machine.state === "offline") ||
        (status === "unknown" && machine.state === "unknown");
      return (
        matchesStatus &&
        (platform === "" || machine.platform === platform) &&
        (version === "" || machine.agentVersion === version) &&
        (tag === "" || labelTokens(machine).includes(tag)) &&
        (container === "" || machine.containersEnabled === (container === "enabled"))
      );
    });
    return matches.toSorted((left, right) => {
      if (sort === "renewal") {
        return (
          (left.billing?.renewalDate || "z").localeCompare(right.billing?.renewalDate || "z") ||
          left.name.localeCompare(right.name)
        );
      }
      if (sort === "name") return left.name.localeCompare(right.name);
      if (sort === "download") return right.networkRxBps - left.networkRxBps;
      if (sort === "upload") return right.networkTxBps - left.networkTxBps;
      if (sort === "recent") return (right.observedAt ?? 0) - (left.observedAt ?? 0);
      return (
        statePriority(left.state) - statePriority(right.state) ||
        left.name.localeCompare(right.name)
      );
    });
  });
  const requestedPage = $derived(Number(page.url.searchParams.get("page") ?? "1"));
  const renewals = $derived.by(() => {
    const now = Date.now();
    const today = isoDay(now);
    const week = isoDay(now + 7 * billingDayMs);
    let overdue = 0;
    let upcoming = 0;
    for (const machine of filteredMachines) {
      const date = machine.billing?.renewalDate;
      if (!date) continue;
      if (date < today) overdue++;
      else if (date <= week) upcoming++;
    }
    return { overdue, upcoming };
  });
  const pageCount = $derived(Math.max(1, Math.ceil(filteredMachines.length / pageSize)));
  const currentPage = $derived(
    Number.isInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, pageCount) : 1,
  );
  const visibleMachines = $derived(
    filteredMachines.slice((currentPage - 1) * pageSize, currentPage * pageSize),
  );
</script>

<svelte:head><title>Machines · {data.workspace.name}</title></svelte:head>

<main class="machines-page">
  <header class="page-header">
    <div>
      <h1>Machines <LiveLabel active={live.live} /></h1>
      <p>
        {data.machines.length}
        {grouped ? "in this group" : queryValue ? "matching machines" : "monitored resources"}
      </p>
    </div>
    {#if data.workspace.role === "admin"}
      <Button onclick={() => (window.location.href = `/${data.workspace.slug}/admin?type=machine`)}>
        <Plus size={14} />Add machine
      </Button>
    {/if}
  </header>

  {#if data.machines.length > 0 || queryValue || grouped}
    <ResourcePages
      pagination={data.pagination}
      description="Search covers all machines. Filters and sorting apply to this group."
    />
    <div class="toolbar">
      {#if renewals.overdue || renewals.upcoming}
        <div class="renewals">
          <strong>Renewals</strong>
          {#if renewals.overdue}<span class="late">{renewals.overdue} overdue</span>{/if}
          {#if renewals.upcoming}<span>{renewals.upcoming} due within 7 days</span>{/if}
          <a href={filterHref("sort", sort === "renewal" ? "priority" : "renewal")}>
            {sort === "renewal" ? "Show problems first" : "Sort by renewal date"}
          </a>
        </div>
      {/if}
      <form class="filters" method="GET">
        {#if draftQuery.trim() === queryValue}
          {#each ["cursor", "direction"] as key}
            {#if page.url.searchParams.get(key)}<input
                type="hidden"
                name={key}
                value={page.url.searchParams.get(key)}
              />{/if}
          {/each}
        {/if}
        {#if status !== "all"}<input type="hidden" name="status" value={status} />{/if}
        <label class="search">
          <Search size={14} />
          <input
            name="q"
            maxlength="100"
            bind:value={draftQuery}
            aria-label="Search machines"
            placeholder="Search machines"
          />
        </label>
        <button class="search-submit" type="submit">Search</button>
        {#if queryValue || activeFilterCount || status !== "all"}<a
            class="clear"
            href={page.url.pathname}
          >
            Clear
          </a>{/if}
        <button
          class="filter-toggle"
          type="button"
          aria-expanded={filtersOpen}
          aria-controls="machine-filter-options"
          onclick={() => (filtersOpen = !filtersOpen)}
        >
          <SlidersHorizontal size={16} />Filters{activeFilterCount ? ` (${activeFilterCount})` : ""}
        </button>
        <div id="machine-filter-options" class="filter-options" class:expanded={filtersOpen}>
          <div class="filter-field">
            <span>Operating system</span>
            <SelectField
              name="platform"
              label="Filter by operating system"
              value={platform}
              options={[
                { value: "", label: "All systems" },
                ...platformOptions.map((option) => ({ value: option, label: option })),
              ]}
            />
          </div>
          <div class="filter-field">
            <span>Agent version</span>
            <SelectField
              name="version"
              label="Filter by Agent version"
              value={version}
              options={[
                { value: "", label: "All versions" },
                ...versionOptions.map((option) => ({ value: option, label: option })),
              ]}
            />
          </div>
          <div class="filter-field">
            <span>Machine label</span>
            <SelectField
              name="tag"
              label="Filter by machine label"
              value={tag}
              options={[
                { value: "", label: "All labels" },
                ...tagOptions.map((option) => ({ value: option, label: option })),
              ]}
            />
          </div>
          <div class="filter-field">
            <span>Container monitoring</span>
            <SelectField
              name="container"
              label="Filter by container monitoring"
              value={container}
              options={[
                { value: "", label: "All container states" },
                { value: "enabled", label: "Containers enabled" },
                { value: "disabled", label: "Containers disabled" },
              ]}
            />
          </div>
          <div class="filter-field">
            <span>Sort order</span>
            <SelectField
              name="sort"
              label="Sort machines"
              value={sort}
              options={[
                { value: "priority", label: "Problems first" },
                { value: "name", label: "Name" },
                { value: "download", label: "Download rate" },
                { value: "upload", label: "Upload rate" },
                { value: "recent", label: "Last report" },
                ...(hasRenewals || sort === "renewal"
                  ? [{ value: "renewal", label: "Renewal date" }]
                  : []),
              ]}
            />
          </div>

          <div class="filter-actions">
            <Button type="submit">Apply filters</Button>
            {#if activeFilterCount > 0}<a href={filterHref("platform", "").split("?")[0]}>
                Reset filters
              </a>{/if}
          </div>
        </div>
      </form>
      <div class="toolbar__row">
        <nav class="segments" aria-label="Filter machine status">
          {#each statusFilters as option}
            <a
              class:active={status === option[0]}
              aria-current={status === option[0] ? "page" : undefined}
              href={filterHref("status", option[0])}
            >
              {option[1]}
            </a>
          {/each}
        </nav>
        <span class="result-count">
          {visibleMachines.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}-{Math.min(
            currentPage * pageSize,
            filteredMachines.length,
          )} of {filteredMachines.length}
        </span>
      </div>
    </div>

    {#if filteredMachines.length > 0}
      <section class="machine-grid" aria-label="Machines">
        {#each visibleMachines as machine (machine.id)}
          <MachineCard {machine} workspaceSlug={data.workspace.slug} />
        {/each}
      </section>
      {#if pageCount > 1}
        <nav class="pagination" aria-label="Machine pages">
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
      <EmptyState
        compact
        icon={Search}
        title="No matching machines"
        description="Change the search query or remove one of the active filters."
      />
    {/if}
  {:else}
    <EmptyState
      icon={Server}
      title="No machines available"
      description="No machine has been configured or granted to this account."
    />
  {/if}
</main>

<style>
  .clear {
    align-self: center;
    color: var(--accent);
    font-size: 13px;
    padding: 8px 0;
  }
  .machines-page {
    width: min(100% - 48px, var(--content-wide));
    margin: 0 auto;
    padding: var(--space-6) 0 var(--space-8);
  }

  .page-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    padding-bottom: var(--space-4);
    border-bottom: 1px solid var(--border);
  }

  h1,
  p {
    margin: 0;
  }

  h1 {
    font-size: var(--text-xl);
    font-weight: 600;
    line-height: var(--leading-xl);
  }

  .page-header p {
    margin-top: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .toolbar {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin: var(--space-4) 0;
  }
  .renewals {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px var(--space-3);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
  .renewals strong {
    color: var(--text);
  }
  .renewals .late {
    color: var(--status-down);
    font-weight: 600;
  }
  .renewals a {
    color: var(--accent);
    text-underline-offset: 3px;
  }
  @media (pointer: coarse) {
    .renewals a {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
    }
  }

  .filters {
    display: flex;
    min-width: 0;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .search {
    display: flex;
    width: 260px;
    height: var(--control-size);
    align-items: center;
    gap: var(--space-2);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-control);
    color: var(--text-faint);
    background: var(--surface);
    box-shadow: 0 1px 2px rgb(16 24 40 / 0.04);
  }

  .search input {
    min-width: 0;
    flex: 1;
    border: 0;
    outline: 0;
    color: var(--text);
    background: transparent;
    font: inherit;
    font-size: var(--text-base);
  }

  .search:focus-within {
    border-color: var(--accent);
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }

  .search-submit {
    height: var(--control-size);
    min-width: 0;
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-button);
    color: var(--text);
    background: var(--surface);
    font: inherit;
    font-size: var(--text-base);
    font-weight: 600;
    cursor: pointer;
    transition:
      border-color 120ms ease,
      background-color 120ms ease;
  }

  .search-submit:hover {
    border-color: var(--border-strong);
    background: var(--surface-subtle);
  }

  .filter-toggle {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    height: var(--control-size);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-button);
    color: var(--text);
    background: var(--surface);
    cursor: pointer;
  }
  .filter-toggle[aria-expanded="true"] {
    border-color: var(--accent);
    color: var(--accent);
  }
  .filter-options {
    display: none;
    flex-basis: 100%;
  }
  .filter-options.expanded {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-card);
    background: var(--surface-subtle);
  }
  .filter-field {
    min-width: 0;
  }
  .filter-field > span {
    display: block;
    margin-bottom: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-xs);
  }
  .filter-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    grid-column: 1 / -1;
  }
  .filter-actions a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: var(--text-muted);
  }

  .toolbar__row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .segments {
    display: flex;
    gap: 2px;
    padding: 4px;
    border-radius: var(--radius-card);
    background: var(--surface-subtle);
  }

  .segments a {
    display: inline-flex;
    height: var(--control-size);
    align-items: center;
    padding: 0 var(--space-3);
    border-radius: var(--radius-button);
    color: var(--text-muted);
    background: transparent;
    font-size: var(--text-sm);
    text-decoration: none;
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .segments a:hover {
    color: var(--text);
  }

  .segments a.active {
    color: var(--text);
    background: var(--surface);
    box-shadow: 0 0 0 1px var(--border);
    font-weight: 600;
  }

  .result-count {
    color: var(--text-faint);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    white-space: nowrap;
  }

  .machine-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
    gap: var(--space-4);
  }

  .pagination {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: var(--space-3);
    margin-top: var(--space-4);
  }

  .pagination a,
  .pagination span {
    display: inline-flex;
    height: var(--control-size);
    align-items: center;
    justify-self: start;
    gap: var(--space-1);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-button);
    font-size: var(--text-sm);
  }

  .pagination a {
    color: var(--text);
    background: var(--surface);
    text-decoration: none;
    transition:
      border-color 120ms ease,
      background-color 120ms ease;
  }

  .pagination a:hover {
    border-color: var(--border-strong);
    background: var(--surface-subtle);
  }

  .pagination span {
    color: var(--text-faint);
  }

  .pagination a:last-child,
  .pagination span:last-child {
    justify-self: end;
  }

  .pagination strong {
    justify-self: center;
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-weight: 500;
  }

  @container (max-width: 768px) {
    .machines-page {
      width: min(100% - 32px, var(--content-wide));
    }
  }

  @container (max-width: 680px) {
    .page-header {
      align-items: flex-start;
    }

    .search {
      width: auto;
      flex: 1 1 180px;
    }
    .filter-toggle {
      flex: 1 0 auto;
      justify-content: center;
    }
    .filter-options.expanded {
      grid-template-columns: minmax(0, 1fr);
    }

    .toolbar__row {
      align-items: flex-start;
      flex-direction: column;
      gap: var(--space-2);
    }

    .result-count {
      align-self: flex-end;
    }

    .segments {
      max-width: 100%;
      flex-wrap: wrap;
    }
    .segments a {
      flex: 1 0 auto;
      justify-content: center;
      padding-inline: var(--space-2);
    }
  }

  @container (max-width: 560px) {
    .machines-page {
      width: min(100% - 48px, var(--content-wide));
      padding-top: var(--space-4);
    }
  }
</style>
