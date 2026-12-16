<script lang="ts">
  import { pickerTools } from "#lib/webmcp/navigation.ts";
  import { page } from "$app/state";
  import { SvelteURLSearchParams } from "svelte/reactivity";
  import {
    ChevronRight,
    ChevronLeft,
    LogOut,
    Plus,
    RotateCcw,
    Search,
    CircleAlert,
  } from "@lucide/svelte";
  import Button from "#lib/components/ui/button/button.svelte";
  import EntryShell from "#lib/components/entry/entry-shell.svelte";
  import WorkspaceIdentity from "#lib/components/entry/workspace-identity.svelte";
  import WorkspaceDefaults from "#lib/components/entry/workspace-defaults.svelte";
  import { entrySubmit } from "#lib/components/entry/entry-submit.ts";
  let { data, form } = $props();
  let pending = $state(false);
  let restoring = $state("");
  const list = $derived(data.workspaces);
  const creating = $derived(
    data.canCreateWorkspace &&
      (page.url.searchParams.get("new") === "1" || form?.kind === "create"),
  );
  const active = $derived(list.workspaces.filter((w) => w.deletedAt === null));
  const deleted = $derived(list.workspaces.filter((w) => w.deletedAt !== null));
  const hasMemberWorkspaces = $derived(active.some((workspace) => workspace.role === "member"));
  const addLabel = $derived(data.add === "service" ? "a service monitor" : "a machine");
  function href(index = list.page, create = false, query = data.query) {
    const params = new SvelteURLSearchParams();
    if (query) params.set("q", query);
    if (index > 1) params.set("page", String(index));
    if (create) params.set("new", "1");
    if (data.add) params.set("add", data.add);
    return `/workspaces${params.size ? "?" + params : ""}`;
  }
  function recoveryLabel(value: number | null) {
    if (value === null || value <= data.now) return "Recovery window expired";
    return `Recoverable until ${new Date(value).toLocaleString()}`;
  }
  function initials(name: string) {
    return name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => Array.from(word)[0])
      .join("")
      .toUpperCase();
  }

  $effect(() => {
    if (!creating && !restoring) {
      return pickerTools(() => ({
        active,
        currentPage: list.page,
        pageCount: list.pages,
        add: data.add === "machine" || data.add === "service" ? data.add : null,
      }));
    }
  });
</script>

<svelte:head><title>{creating ? "New workspace" : "Workspaces"} · AlphaPing</title></svelte:head>
<EntryShell size="list">
  {#snippet tools()}
    <form action="?/logout" method="POST">
      <button type="submit" class="sign-out"><LogOut size={15} />Sign out</button>
    </form>
  {/snippet}
  {#if creating}
    <section class="sheet" aria-labelledby="new-title">
      <header>
        <h1 id="new-title">New workspace</h1>
        <p class="lead">Create a separate space for a team or project.</p>
      </header>
      <form
        class="stack"
        action="?/create"
        method="POST"
        aria-busy={pending}
        use:entrySubmit={{ busy: (value) => (pending = value) }}
      >
        {#if form?.message}<p class="notice" role="alert" tabindex="-1">
            <CircleAlert size={17} />{form.message}
          </p>{/if}
        {#if data.add}<input type="hidden" name="add" value={data.add} />{/if}
        <WorkspaceIdentity />
        <h2 class="defaults">Monitoring defaults</h2>
        <WorkspaceDefaults />
        <div class="footer">
          <a class="link cancel" href={href()}>Cancel</a><Button type="submit" disabled={pending}>
            {pending ? "Creating…" : "Create workspace"}
          </Button>
        </div>
      </form>
    </section>
  {:else}
    <section class="sheet" aria-labelledby="choose-title">
      <header class="choose">
        <div>
          <h1 id="choose-title">Choose a workspace</h1>
          <p class="lead">Signed in as {data.email}</p>
        </div>
        {#if data.canCreateWorkspace}<a class="new" href={href(list.page, true)}>
            <Plus size={16} />New workspace
          </a>{/if}
      </header>
      {#if data.add}
        <p class="notice">
          Choose a workspace you administer to add {addLabel}.{#if hasMemberWorkspaces}
            Member workspaces open in the dashboard.{/if}
        </p>
      {/if}
      {#if form?.message}<p class="notice" role="alert" tabindex="-1">
          <CircleAlert size={17} />{form.message}
        </p>{/if}
      {#if list.total > 5 || data.query}
        <form method="GET" role="search" class="search">
          {#if data.add}<input type="hidden" name="add" value={data.add} />{/if}
          <div>
            <Search size={16} /><input
              name="q"
              type="search"
              placeholder="Name or URL"
              aria-label="Find workspaces by name or URL"
              value={data.query}
              maxlength="80"
            />
          </div>
          <Button type="submit" variant="secondary">Search</Button>
          {#if data.query}<a class="link" href={href(1, false, "")}>Clear</a>{/if}
        </form>
      {/if}
      {#if active.length}
        <ul class="rows" aria-label="Active workspaces">
          {#each active as workspace (workspace.id)}
            {@const add = data.add && workspace.role === "admin"}
            <li>
              <a href={`/${workspace.slug}${add ? `/admin?type=${data.add}` : ""}`}>
                <span class="sr">{add ? `Add ${addLabel} to` : "Open"}</span>
                <span
                  class="initials"
                  class:alternate={workspace.slug.charCodeAt(0) % 2 === 0}
                  aria-hidden="true"
                >
                  {initials(workspace.name)}
                </span>
                <div class="identity">
                  <strong>{workspace.name}</strong>
                  <span>/{workspace.slug}</span>
                </div>
                <span class="role">
                  {workspace.role === "admin" ? "Administrator" : "Member"}
                </span>
                <ChevronRight size={18} aria-hidden="true" />
              </a>
            </li>
          {/each}
        </ul>
      {:else if list.total === 0}
        <div class="empty" role="status">
          <h2>{data.query ? "No matching workspaces" : "No workspaces available"}</h2>
          <p class="lead">
            {data.query
              ? "Search by another name or URL."
              : "Ask an administrator to invite you, or switch to the account that received the invitation."}
          </p>
          {#if data.query}<a class="link" href={href(1, false, "")}>Show all workspaces</a>{/if}
        </div>
      {/if}
      {#if deleted.length}
        <section class="recovery">
          <header>
            <h2>Pending deletion</h2>
            <p class="lead">
              Administrators can restore a workspace before its recovery window closes.
            </p>
          </header>
          {#each deleted as workspace (workspace.id)}
            <article>
              <div class="identity">
                <strong>{workspace.name}</strong><span>/{workspace.slug}</span>
                <p class="hint">{recoveryLabel(workspace.recoverableUntil)}</p>
              </div>
              {#if workspace.role === "admin" && (workspace.recoverableUntil ?? 0) > data.now}
                <form
                  method="POST"
                  action="?/restore"
                  aria-busy={restoring === workspace.id}
                  use:entrySubmit={{ busy: (value) => (restoring = value ? workspace.id : "") }}
                >
                  <input type="hidden" name="workspaceId" value={workspace.id} />
                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={!!restoring}
                    aria-label={`Restore ${workspace.name}`}
                  >
                    <RotateCcw size={15} />{restoring === workspace.id ? "Restoring…" : "Restore"}
                  </Button>
                </form>
              {/if}
            </article>
          {/each}
        </section>
      {/if}
      {#if list.pages > 1}
        <nav aria-label="Workspace pages">
          {#if list.page > 1}<a class="link" href={href(list.page - 1)}>
              <ChevronLeft size={16} />Previous
            </a>{:else}<span></span>{/if}
          <span>
            {(list.page - 1) * list.pageSize + 1}–{Math.min(list.page * list.pageSize, list.total)} of
            {list.total}{list.totalCapped ? "+" : ""}
          </span>
          {#if list.page < list.pages}<a class="link" href={href(list.page + 1)}>
              Next<ChevronRight size={16} />
            </a>{:else}<span></span>{/if}
        </nav>
      {/if}
    </section>
  {/if}
</EntryShell>

<style>
  .sr {
    position: absolute;
    clip-path: inset(50%);
    width: 1px;
    height: 1px;
    overflow: hidden;
    white-space: nowrap;
  }
  .sign-out,
  .new {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    font-size: 14px;
    text-decoration: none;
    cursor: pointer;
    border-radius: var(--radius-control);
    font-weight: 540;
    white-space: nowrap;
  }
  .sign-out {
    color: var(--text-muted);
    border: 0;
    background: transparent;
    min-height: 36px;
    padding: 0 7px;
  }
  .sign-out:hover {
    color: var(--text);
    background: var(--surface-subtle);
  }
  .new {
    border: 1px solid var(--border-strong);
    color: var(--text);
    padding: 0 14px;
    min-height: 40px;
  }
  .new:hover {
    background: var(--accent-soft);
    border-color: var(--accent);
    color: var(--accent);
  }
  .choose,
  .search,
  .recovery article,
  nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    flex-wrap: wrap;
  }
  .choose > div {
    min-width: 0;
    flex: 1 1 240px;
  }
  .search {
    gap: 10px;
  }
  .search div {
    flex: 1 1 160px;
    min-width: 0;
    position: relative;
  }
  .search div :global(svg) {
    position: absolute;
    top: 50%;
    left: 12px;
    transform: translateY(-50%);
    color: var(--text-muted);
    pointer-events: none;
  }
  .search input[type="search"] {
    padding-left: 36px;
  }
  .rows {
    list-style: none;
    padding: 0;
    display: grid;
    gap: 10px;
    min-width: 0;
  }
  .rows li {
    min-width: 0;
  }
  .rows a {
    display: grid;
    grid-template-columns: 42px minmax(0, 1fr) auto auto;
    gap: 14px;
    align-items: center;
    min-height: 78px;
    border: 1px solid var(--border);
    border-radius: var(--radius-card);
    padding: 14px 16px;
    color: var(--text);
    text-decoration: none;
    background: var(--surface);
  }
  .rows a:hover,
  .rows a:focus-visible {
    background: color-mix(in srgb, var(--accent) 3%, var(--surface));
    border-color: color-mix(in srgb, var(--accent) 52%, var(--border));
  }
  .initials {
    display: grid;
    place-items: center;
    width: 42px;
    height: 42px;
    font-weight: 600;
    letter-spacing: -0.4px;
    font-size: 17px;
    background: var(--accent-soft);
    color: var(--accent);
    border-radius: var(--radius-card);
  }
  .initials.alternate {
    background: var(--surface-subtle);
    color: var(--text-muted);
  }
  .identity {
    display: grid;
    min-width: 0;
    gap: 3px;
    overflow-wrap: anywhere;
  }
  .identity strong {
    font-size: 16px;
    font-weight: 580;
    line-height: 1.4;
  }
  .identity span {
    font: 13px/1.45 var(--font-mono);
    color: var(--text-muted);
  }
  .role,
  .rows a :global(svg),
  nav,
  .cancel {
    color: var(--text-muted);
    font-size: 13px;
  }
  .rows a:hover :global(svg) {
    color: var(--accent);
  }
  .empty {
    padding: 28px 16px;
    background: var(--surface-subtle);
    border-radius: var(--radius-card);
    text-align: center;
  }
  .recovery {
    display: grid;
    gap: 16px;
  }
  .recovery article,
  .defaults,
  nav {
    border-top: 1px solid var(--border);
    padding-top: 16px;
  }
  .recovery article div {
    flex: 1 1 220px;
  }
  .cancel {
    padding: 0 6px;
  }
  @media (max-width: 540px) {
    .new {
      min-height: 44px;
      width: 100%;
    }
    .choose > div {
      flex-basis: 100%;
    }
    .rows a {
      padding: 13px 12px;
      grid-template-columns: 36px minmax(0, 1fr) auto;
      gap: 4px 11px;
    }
    .initials {
      width: 36px;
      height: 36px;
      font-size: 15px;
      grid-row: span 2;
    }
    .role {
      grid-column: 2;
    }
    .rows a :global(svg) {
      grid-row: 1 / 3;
      grid-column: 3;
    }
    .search div {
      flex-basis: 135px;
    }
    nav {
      gap: 6px;
    }
    .sign-out {
      font-size: 13px;
      gap: 4px;
      padding: 0 3px;
    }
  }
</style>
