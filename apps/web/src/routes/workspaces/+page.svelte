<script lang="ts">
  import SiteLogo from "#lib/components/layout/site-logo.svelte";
  import {
    ArrowRight,
    Building2,
    ChevronLeft,
    ChevronRight,
    Clock3,
    LogOut,
    Plus,
    RotateCcw,
  } from "@lucide/svelte";

  import { saveForm } from "#lib/components/ui/save-form.ts";
  import ThemeToggle from "#lib/components/layout/theme-toggle.svelte";
  import Button from "#lib/components/ui/button/button.svelte";

  let { data, form } = $props();

  let name = $state("");
  let customSlug = $state<string | null>(null);
  const slug = $derived(
    customSlug ??
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .slice(0, 48)
        .replace(/^-|-$/g, ""),
  );
  let createOpen = $derived(form?.kind === "create");
  let creator = $state<HTMLDetailsElement>();
  function closeForm() {
    if (!creator) return;
    createOpen = false;
    creator.querySelector("summary")?.focus();
  }

  function recoveryLabel(value: number | null): string {
    if (value === null) return "";
    if (value <= data.now) return "Recovery window expired";
    return `Recoverable until ${new Date(value).toLocaleString()}`;
  }

  function paginationHref(value: number): string {
    if (value <= 1) return "/workspaces";
    return `/workspaces?page=${value}`;
  }
</script>

<svelte:head><title>Workspaces · AlphaPing</title></svelte:head>

<main>
  <header class="page-header">
    <div class="brand"><SiteLogo size={36} /><strong>AlphaPing</strong></div>
    <form method="POST" action="?/logout">
      <ThemeToggle />
      <Button type="submit" variant="secondary"><LogOut size={13} />Sign out</Button>
    </form>
  </header>

  <section class="workspace-list" aria-labelledby="workspace-heading">
    <header>
      <div>
        <h1 id="workspace-heading">Workspaces</h1>
        <p>
          {data.workspaces.activeCount}{data.workspaces.activeCountCapped ? "+" : ""} active · Select
          a workspace to continue.
        </p>
      </div>
    </header>
    {#if data.canCreateWorkspace}
      <details class="create-workspace" bind:this={creator} bind:open={createOpen}>
        <summary><Plus size={13} />New workspace</summary>
        <form method="POST" action="?/create" use:saveForm>
          <h2>Workspace details</h2>
          {#if form?.kind === "create" && form.message}<p class="error" role="alert">
              {form.message}
            </p>{/if}
          <div class="create-fields">
            <label>
              <span>Name</span><input
                name="name"
                placeholder="Operations"
                bind:value={name}
                required
                minlength="2"
                maxlength="80"
              />
            </label>
            <label>
              <span>URL slug</span><input
                value={slug}
                oninput={(event) => (customSlug = event.currentTarget.value)}
                placeholder="operations"
                name="slug"
                pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                minlength="3"
                maxlength="48"
                required
              /><small>Use 3–48 lowercase letters, digits or hyphens.</small>
            </label>
            <label>
              <span>Default sampling interval</span><select name="defaultSamplingIntervalSeconds">
                <option value="5">5 seconds</option><option value="10" selected>
                  10 seconds
                </option><option value="15">15 seconds</option><option value="30">
                  30 seconds
                </option><option value="60">60 seconds</option>
              </select>
            </label>
            <label>
              <span>Dashboard access</span><select name="dashboardVisibility">
                <option value="private">Private</option><option value="authenticated">
                  Authenticated
                </option><option value="public">Public status</option>
              </select>
            </label>
            <label>
              <span>Raw data retention</span><select name="rawDays">
                <option value="7">7 days</option><option value="14">14 days</option><option
                  value="30"
                >
                  30 days
                </option>
              </select>
            </label>
          </div>
          <footer>
            <Button type="button" variant="secondary" onclick={closeForm}>Cancel</Button>
            <Button type="submit"><Plus size={13} />Create workspace</Button>
          </footer>
        </form>
      </details>
    {/if}

    {#if (!data.canCreateWorkspace && form?.kind === "create" && form.message) || (form?.kind === "restore" && form.message)}<p
        class="error"
        role="alert"
      >
        {form.message}
      </p>{/if}

    <div class="rows">
      {#each data.workspaces.workspaces as workspace (workspace.id)}
        <article class:deleted={workspace.deletedAt !== null}>
          <Building2 size={17} />
          <div class="identity">
            <strong>{workspace.name}</strong>
            <span>/{workspace.slug} · {workspace.role}</span>
          </div>
          {#if workspace.deletedAt === null}
            <a href={`/${workspace.slug}`} aria-label={`Open ${workspace.name}`}>
              Open <ArrowRight size={13} />
            </a>
          {:else}
            <div class="recovery">
              <span><Clock3 size={12} />{recoveryLabel(workspace.recoverableUntil)}</span>
              {#if workspace.role === "admin" && (workspace.recoverableUntil ?? 0) > data.now}
                <form method="POST" action="?/restore" use:saveForm>
                  <input type="hidden" name="workspaceId" value={workspace.id} />
                  <Button type="submit" variant="secondary"><RotateCcw size={13} />Restore</Button>
                </form>
              {/if}
            </div>
          {/if}
        </article>
      {:else}
        <p class="empty">No active workspace memberships are available.</p>
      {/each}
    </div>
    {#if data.workspaces.pages > 1}
      <nav class="pagination" aria-label="Workspace pages">
        {#if data.workspaces.page > 1}
          <a href={paginationHref(data.workspaces.page - 1)}><ChevronLeft size={14} />Previous</a>
        {:else}<span><ChevronLeft size={14} />Previous</span>{/if}
        <strong>
          {(data.workspaces.page - 1) * data.workspaces.pageSize + 1}-{Math.min(
            data.workspaces.page * data.workspaces.pageSize,
            data.workspaces.total,
          )} of {data.workspaces.total}{data.workspaces.totalCapped ? "+" : ""}
        </strong>
        {#if data.workspaces.page < data.workspaces.pages}
          <a href={paginationHref(data.workspaces.page + 1)}>Next<ChevronRight size={14} /></a>
        {:else}<span>Next<ChevronRight size={14} /></span>{/if}
      </nav>
    {/if}
  </section>
</main>

<style>
  main {
    width: min(100% - 24px, var(--content-form));
    margin: 0 auto;
    padding: var(--space-6) 0 var(--space-8);
  }

  .page-header,
  .workspace-list > header,
  article,
  .brand,
  .recovery,
  .recovery > span,
  article > a {
    display: flex;
    align-items: center;
  }

  .page-header {
    justify-content: space-between;
    padding-bottom: var(--space-4);
    border-bottom: 1px solid var(--border);
  }

  .brand {
    gap: var(--space-2);
  }

  .brand strong {
    font-size: var(--text-base);
  }

  .workspace-list {
    position: relative;
    margin-top: var(--space-6);
  }

  .workspace-list > header {
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-4);
    margin-bottom: var(--space-4);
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

  .workspace-list header p,
  .identity span,
  .recovery > span,
  .empty {
    color: var(--text-muted);
  }

  .workspace-list header p {
    margin-top: var(--space-1);
    font-size: var(--text-sm);
    line-height: var(--leading-sm);
  }

  .page-header form,
  footer {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  h2 {
    margin: 0;
    font-size: 17px;
  }
  .create-fields small {
    display: block;
    margin-top: 6px;
    font-size: 12px;
    color: var(--text-muted);
    line-height: 1.5;
  }
  @media (min-width: 561px) {
    .create-workspace summary {
      position: absolute;
      top: 0;
      right: 0;
    }
    .workspace-list > header {
      padding-right: 180px;
    }
  }
  .create-workspace summary {
    display: inline-flex;
    min-height: var(--control-size);
    align-items: center;
    gap: var(--space-2);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-button);
    color: var(--accent-ink);
    background: var(--accent);
    font-size: var(--text-base);
    font-weight: 600;
    list-style: none;
    cursor: pointer;
    transition:
      background-color 140ms ease,
      border-color 140ms ease;
  }

  .create-workspace summary:hover,
  .create-workspace[open] summary {
    border-color: var(--border-strong);
    background: var(--surface-subtle);
    color: var(--text);
  }

  .create-workspace summary::-webkit-details-marker {
    display: none;
  }

  .create-workspace form {
    display: grid;
    margin-bottom: 20px;
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-panel);
    background: var(--surface);
    box-shadow: 0 2px 5px rgb(0 0 0 / 0.035);
  }

  .create-fields {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: var(--space-3);
  }

  @media (min-width: 561px) {
    .create-fields label {
      grid-column: span 2;
    }
    .create-fields label:nth-child(-n + 2) {
      grid-column: span 3;
    }
  }

  .create-fields span {
    display: block;
    margin-bottom: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-xs);
    font-weight: 600;
  }

  .create-fields input,
  .create-fields select {
    width: 100%;
    min-height: var(--control-size);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-control);
    color: var(--text);
    background: var(--surface);
    font: inherit;
  }

  .rows {
    border-top: 1px solid var(--border);
  }

  article {
    position: relative;
    min-height: 60px;
    gap: var(--space-3);
    margin: 0;
    padding: var(--space-3);
    border-bottom: 1px solid var(--border);
    border-radius: var(--radius-card);
    transition: background-color 140ms ease;
  }

  article:hover {
    background: var(--surface-subtle);
  }

  article > :global(svg) {
    flex: none;
    color: var(--text-faint);
  }

  article.deleted,
  article.deleted:hover {
    background: color-mix(in srgb, var(--status-down-bg) 40%, transparent);
  }

  .identity {
    min-width: 0;
    flex: 1;
  }

  .identity strong,
  .identity span {
    display: block;
  }

  .identity strong {
    overflow: hidden;
    font-size: var(--text-base);
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .identity span {
    overflow-wrap: anywhere;
    margin-top: var(--space-1);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
  }

  article > a {
    min-height: var(--control-size);
    flex: none;
    gap: var(--space-1);
    color: var(--accent);
    font-size: var(--text-sm);
    font-weight: 600;
    text-decoration: none;
  }

  article > a::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: var(--radius-card);
  }
  article > a:hover {
    text-decoration: underline;
  }

  .recovery {
    gap: var(--space-3);
  }

  .recovery > span {
    gap: var(--space-1);
    font-size: var(--text-xs);
  }

  .error {
    margin-bottom: var(--space-3);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-button);
    color: var(--status-down);
    background: var(--status-down-bg);
    font-size: var(--text-sm);
    line-height: var(--leading-sm);
  }

  .empty {
    padding: var(--space-5) var(--space-3);
    font-size: var(--text-sm);
  }

  .pagination {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding-top: var(--space-3);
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

  .pagination strong {
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  @media (max-width: 560px) {
    .workspace-list > header {
      width: 100%;
      align-items: flex-start;
      flex-direction: column;
    }

    .create-workspace,
    .create-workspace summary {
      width: 100%;
    }

    .create-workspace summary {
      justify-content: center;
    }

    .create-workspace form {
      width: 100%;
      margin-top: var(--space-2);
    }

    .create-fields {
      grid-template-columns: 1fr;
    }

    .create-fields :is(input, select) {
      font-size: 16px;
    }
    article.deleted {
      align-items: flex-start;
      flex-wrap: wrap;
    }

    article.deleted .identity {
      width: calc(100% - 17px - var(--space-3));
      flex: none;
    }

    .recovery {
      width: 100%;
      justify-content: flex-end;
      padding-left: calc(17px + var(--space-3));
    }

    .recovery {
      align-items: flex-end;
      flex-direction: column;
      gap: var(--space-2);
    }
  }
</style>
