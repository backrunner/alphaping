<script lang="ts">
  import { ChevronLeft, ChevronRight, ChevronDown, Search } from "@lucide/svelte";
  import Heading from "#lib/components/admin/page-heading.svelte";
  let { data } = $props();
  let query = $state("");
  const entries = $derived(
    data.audit.entries.filter((entry) =>
      [entry.action, entry.actorName, entry.actorEmail, entry.resourceType, entry.resourceId]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    ),
  );
  const dates = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
</script>

<svelte:head><title>Audit log · AlphaPing</title></svelte:head>
<main>
  <Heading
    title="Audit log"
    description="Review workspace changes and who made them. All times are UTC."
  >
    <span>{data.audit.total}{data.audit.totalCapped ? "+" : ""} entries</span>
  </Heading>
  <section class="panel" aria-label="Workspace audit log">
    <div class="toolbar">
      <label>
        <Search size={16} /><input
          type="search"
          placeholder="Filter this page"
          aria-label="Filter this page by action, actor or resource"
          bind:value={query}
        />
      </label>
      {#if data.audit.pages > 1}
        <nav aria-label="Audit log pages">
          {#if data.audit.page > 1}<a
              href={`?page=${data.audit.page - 1}`}
              onclick={() => (query = "")}
            >
              <ChevronLeft size={14} />Newer
            </a>{/if}
          <span>Page {data.audit.page} of {data.audit.pages}</span>
          {#if data.audit.page < data.audit.pages}<a
              href={`?page=${data.audit.page + 1}`}
              onclick={() => (query = "")}
            >
              Older<ChevronRight size={14} />
            </a>{/if}
        </nav>
      {/if}
    </div>
    <div class="columns labels" aria-hidden="true">
      <span>Time (UTC)</span><span>Action</span><span>Actor</span><span>Resource</span>
    </div>
    {#each entries as entry (entry.id)}
      {@const iso = new Date(entry.createdAt).toISOString()}
      <details>
        <summary class="columns">
          <time datetime={iso}>
            {dates.format(entry.createdAt)}<small>{iso.slice(11, 19)}</small>
          </time>
          <strong>{entry.action}</strong>
          <div>
            {entry.actorName}{#if entry.actorEmail}<small>{entry.actorEmail}</small>{/if}
          </div>
          <div>
            {entry.resourceType.replaceAll("_", " ")}<small>
              {entry.resourceId.slice(0, 12)}{entry.resourceId.length > 12 ? "…" : ""}
            </small>
          </div>
          <ChevronDown size={16} />
        </summary>
        <dl>
          <dt>Resource ID</dt>
          <dd>{entry.resourceId}</dd>
          <dt>Before digest</dt>
          <dd>{entry.beforeDigest ?? "None"}</dd>
          <dt>After digest</dt>
          <dd>{entry.afterDigest ?? "None"}</dd>
        </dl>
      </details>
    {:else}
      <p role="status">
        {query
          ? "No matches on this page. Clear the filter to see all entries."
          : "No changes have been recorded yet."}
      </p>
    {/each}
  </section>
</main>

<style>
  .toolbar,
  nav,
  label,
  a {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .toolbar {
    justify-content: space-between;
    flex-wrap: wrap;
    margin-bottom: 18px;
  }
  nav {
    flex-wrap: wrap;
  }
  span,
  small,
  label,
  nav {
    color: var(--text-muted);
    font-size: 13px;
  }
  a {
    color: var(--accent);
    text-decoration: none;
    gap: 4px;
  }
  label {
    width: min(100%, 390px);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-control);
    padding: 0 10px;
  }
  input {
    color: var(--text);
    border: none;
    min-width: 0;
    flex: 1;
    background: transparent;
    min-height: var(--control-size);
  }
  .columns {
    display: grid;
    grid-template-columns: 135px minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr) 18px;
    gap: 16px;
    padding: 12px;
    align-items: center;
    line-height: 1.5;
    font-size: 14px;
  }
  .labels,
  summary:hover,
  details[open] {
    background: var(--surface-subtle);
    border-radius: var(--radius-control);
  }
  .labels {
    font-weight: 550;
  }
  details {
    border-bottom: 1px solid var(--border);
    overflow-wrap: anywhere;
  }
  summary {
    cursor: pointer;
    list-style: none;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  details[open] :global(svg) {
    transform: rotate(180deg);
  }
  strong {
    font-weight: 550;
  }
  time {
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  small {
    display: block;
  }
  dl {
    display: grid;
    grid-template-columns: 105px minmax(0, 1fr);
    gap: 8px;
    font-size: 13px;
    padding: 10px 12px 16px;
    margin: 0;
  }
  dt {
    color: var(--text-muted);
  }
  dd {
    margin: 0;
    font-family: var(--font-mono);
  }
  @container (max-width:790px) {
    .labels {
      display: none;
    }
    summary.columns {
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 6px;
      padding: 14px 0;
    }
    summary strong {
      grid-row: 1;
    }
    summary :global(svg) {
      grid-column: 2;
      grid-row: 1;
    }
    summary time,
    summary div {
      grid-column: 1/-1;
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      color: var(--text-muted);
      font-size: 13px;
    }
    dl {
      grid-template-columns: 1fr;
      gap: 5px;
    }
  }
</style>
