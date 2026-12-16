<script lang="ts">
  import { ArrowRight, Search, TriangleAlert } from "@lucide/svelte";
  import type { PublicStatusMachine } from "@alphaping/db";
  import { publicStatusText } from "@alphaping/contracts";
  import { machineHasIssue } from "#lib/public-status-view.ts";
  import PublicMachineNoResults from "./public-machine-no-results.svelte";
  import MachineLayout from "./machine-layout.svelte";
  import PublicMachineCard from "./public-machine-card.svelte";

  let {
    machines,
    workspaceSlug,
  }: { machines: readonly PublicStatusMachine[]; workspaceSlug: string } = $props();

  let query = $state("");
  let issuesOnly = $state(false);
  let search = $state<HTMLInputElement>();
  const term = $derived(query.trim().toLowerCase());
  const issues = $derived(machines.filter((machine) => machineHasIssue(machine.state)));
  const filtered = $derived(
    (issuesOnly ? issues : machines).filter((machine) =>
      `${machine.name} ${machine.description}`.toLowerCase().includes(term),
    ),
  );
  const visible = $derived(filtered.slice(0, 12));
  const allHref = $derived.by(() => {
    const path = `/status/${workspaceSlug}/machines`;
    const safeQuery = publicStatusText(query.trim());
    const params = [
      safeQuery && `q=${encodeURIComponent(safeQuery)}`,
      issuesOnly && "status=issues",
    ].filter(Boolean);
    return params.length ? `${path}?${params.join("&")}` : path;
  });
</script>

<section aria-labelledby="public-machines-title">
  <header>
    <h2 id="public-machines-title">Machines <span aria-live="polite">{filtered.length}</span></h2>
    {#if issues.length || issuesOnly}
      <button
        type="button"
        class="issues"
        aria-pressed={issuesOnly}
        onclick={() => (issuesOnly = !issuesOnly)}
      >
        <TriangleAlert size={14} />{issues.length}
        {issues.length === 1 ? "issue" : "issues"}
      </button>
    {/if}
    {#if machines.length > 1 || query}
      <label class="search">
        <Search size={16} />
        <input
          type="search"
          bind:this={search}
          aria-label="Find a public machine"
          placeholder="Search machines"
          autocomplete="off"
          bind:value={query}
        />
      </label>
    {/if}
    <div class="views"><MachineLayout /></div>
    <a class="all-link" href={allHref}>View all<ArrowRight size={15} /></a>
  </header>
  {#if visible.length}
    <div class="machine-grid">
      {#each visible as machine (machine.slug)}<PublicMachineCard
          {machine}
          {workspaceSlug}
        />{/each}
    </div>
    {#if filtered.length > visible.length}
      <a class="more" href={allHref}>View all {filtered.length} machines<ArrowRight size={15} /></a>
    {/if}
  {:else}
    <PublicMachineNoResults
      hasSearch={!!term}
      hasStatus={issuesOnly}
      clear={() => {
        query = "";
        issuesOnly = false;
        search?.focus();
      }}
    />
  {/if}
</section>

<style>
  section {
    margin-top: var(--space-6);
  }
  header,
  h2,
  a,
  .search,
  button {
    display: flex;
    align-items: center;
  }
  header {
    gap: 8px 16px;
    flex-wrap: wrap;
    margin-bottom: 16px;
  }
  h2 {
    gap: 10px;
    margin: 0;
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
  a,
  button {
    justify-content: center;
    gap: 6px;
    min-height: max(36px, var(--control-size));
    font-size: var(--text-sm);
    font-weight: 520;
    color: var(--accent);
    text-decoration: none;
    border-radius: var(--radius-button);
  }
  a:hover {
    text-decoration: underline;
  }
  .all-link {
    margin-left: auto;
  }
  .views {
    margin-left: auto;
  }
  .search + .views,
  .views + .all-link {
    margin-left: 0;
  }
  .search {
    gap: 8px;
    margin-left: auto;
    width: 220px;
    padding: 0 12px;
    height: max(38px, var(--control-size));
    border: 1px solid var(--border);
    border-radius: var(--radius-control);
    color: var(--text-faint);
    background: var(--surface);
  }
  .search:focus-within {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }
  input {
    min-width: 0;
    flex: 1;
    border: 0;
    outline: 0;
    padding: 0;
    background: transparent;
    color: var(--text);
    font-size: var(--text-sm);
  }
  input::placeholder {
    color: var(--text-faint);
  }
  button {
    padding: 0 10px;
    background: var(--surface);
    border: 1px solid var(--border);
    cursor: pointer;
  }
  .issues {
    color: var(--status-degraded);
  }
  .issues:hover,
  .issues[aria-pressed="true"] {
    border-color: currentColor;
    background: var(--status-degraded-bg);
  }
  .machine-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
    gap: 16px;
  }
  :global([data-density="compact"]) .machine-grid {
    gap: 10px;
  }
  @media (min-width: 800px) {
    :global([data-density="compact"]) .machine-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .more {
    margin: 12px auto 0;
    width: fit-content;
  }
  @media (max-width: 780px) {
    header {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto;
      gap: 8px;
    }
    h2 {
      font-size: 19px;
      gap: 6px;
    }
    .views {
      grid-row: 1;
      grid-column: 2;
    }
    .search {
      grid-column: 1 / 3;
      grid-row: 2;
      width: 100%;
    }
    .issues {
      grid-row: 2;
      justify-self: end;
      grid-column: 3;
    }
    .search:nth-child(2) {
      grid-column: 1 / -1;
    }
    header .all-link {
      grid-row: 1;
      grid-column: 3;
      justify-self: end;
    }
  }
  @media (max-width: 360px) {
    .views {
      display: none;
    }
    .search {
      grid-column: 1 / 3;
    }
  }
</style>
