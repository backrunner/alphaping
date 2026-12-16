<script lang="ts">
  import SearchField from "#lib/components/ui/search-field.svelte";
  import { registerTools, snapshot } from "#lib/webmcp/registry.ts";
  import Disclosure from "#lib/components/ui/disclosure.svelte";
  import { ChevronLeft, ChevronRight } from "@lucide/svelte";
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

  $effect(() =>
    registerTools([
      snapshot(
        "alphaping_audit",
        "Read visible audit actions and resource types on this page. Times are epoch ms.",
        () => ({
          page: data.audit.page,
          pages: data.audit.pages,
          entries: entries.map(({ action, createdAt, resourceType }) => ({
            action,
            createdAt,
            resourceType,
          })),
        }),
      ),
    ]),
  );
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
      <SearchField
        label="Filter this page by action, actor or resource"
        placeholder="Filter this page"
        bind:value={query}
      />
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
      <div class="entry">
        <Disclosure variant="record">
          {#snippet label()}<span class="columns">
              <time datetime={iso}>
                {dates.format(entry.createdAt)}<small>{iso.slice(11, 19)}</small>
              </time>
              <strong>{entry.action}</strong>
              <span>
                {entry.actorName}{#if entry.actorEmail}<small>{entry.actorEmail}</small>{/if}
              </span>
              <span>
                {entry.resourceType.replaceAll("_", " ")}<small>
                  {entry.resourceId.slice(0, 12)}{entry.resourceId.length > 12 ? "…" : ""}
                </small>
              </span>
            </span>
          {/snippet}
          <dl>
            <dt>Resource ID</dt>
            <dd>{entry.resourceId}</dd>
            <dt>Before digest</dt>
            <dd>{entry.beforeDigest ?? "None"}</dd>
            <dt>After digest</dt>
            <dd>{entry.afterDigest ?? "None"}</dd>
          </dl>
        </Disclosure>
      </div>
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
  a {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .toolbar {
    --search-width: 390px;
    justify-content: space-between;
    flex-wrap: wrap;
    margin-bottom: 18px;
  }
  nav {
    flex-wrap: wrap;
  }
  span,
  small,
  nav {
    color: var(--text-muted);
    font-size: 13px;
  }
  a {
    color: var(--accent);
    text-decoration: none;
    gap: 4px;
  }
  .columns {
    display: grid;
    grid-template-columns: 135px minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr);
    gap: 16px;
    flex: 1;
    min-width: 0;
    padding: 12px 0;
    align-items: center;
    line-height: 1.5;
    font-size: 14px;
  }
  .labels,
  .entry:has(> :global([data-state="open"])) {
    background: var(--surface-subtle);
    border-radius: var(--radius-control);
  }
  .labels {
    padding-inline: 13px 44px;
    font-weight: 550;
  }
  .entry {
    border-bottom: 1px solid var(--border);
    overflow-wrap: anywhere;
  }
  strong {
    color: var(--text);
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
    span.columns {
      grid-template-columns: minmax(0, 1fr);
      gap: 6px;
      padding: 14px 0;
    }
    .columns strong {
      grid-row: 1;
    }
    .columns time,
    .columns > span {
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
