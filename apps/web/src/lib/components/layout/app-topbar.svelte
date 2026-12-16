<script lang="ts">
  import SelectField from "#lib/components/ui/select/select.svelte";
  import { page } from "$app/state";
  import { ChevronsUpDown, Menu, PanelsTopLeft, Search, ShieldCheck } from "@lucide/svelte";
  import type { WorkspaceShellData } from "@alphaping/db";

  import ThemeToggle from "#lib/components/layout/theme-toggle.svelte";

  let {
    shell,
    menuOpen,
    onmenu,
  }: { shell: WorkspaceShellData; menuOpen: boolean; onmenu: () => void } = $props();

  const scopes = $derived([
    ...(shell.navigation.machines ? ["machines"] : []),
    ...(shell.navigation.services ? ["services"] : []),
  ]);
  const collection = $derived(
    scopes.some((scope) => page.url.pathname === `/${shell.workspace.slug}/${scope}`),
  );
  let target = $derived(
    scopes.find((scope) => page.url.pathname.startsWith(`/${shell.workspace.slug}/${scope}`)) ??
      scopes[0],
  );
  const searchLabel = $derived(target === "services" ? "Search services" : "Search machines");
  let searchInput = $state<HTMLInputElement>();
  let expanded = $state(false);
  function focusSearch(event: KeyboardEvent) {
    if (menuOpen || !target || document.querySelector('[role="dialog"], [role="alertdialog"]'))
      return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (collection) {
        document.querySelector<HTMLInputElement>("main input[name=q]")?.select();
        return;
      }
      expanded = true;
      requestAnimationFrame(() => searchInput?.select());
    }
  }
</script>

<svelte:window onkeydown={focusSearch} />
<header class="topbar" class:expanded>
  <button
    id="workspace-mobile-menu"
    class="icon-button mobile-menu"
    aria-label="Open navigation"
    title="Open navigation"
    aria-controls="workspace-navigation"
    aria-expanded={menuOpen}
    onclick={onmenu}
  >
    <Menu size={17} />
  </button>

  <a class="workspace-context" href="/workspaces" title="Switch workspace">
    <PanelsTopLeft size={17} /><span>{shell.workspace.name}</span><ChevronsUpDown size={14} />
  </a>
  {#if target && !collection}
    <button
      class="icon-button mobile-search"
      aria-label="Search monitors"
      title="Search monitors"
      aria-expanded={expanded}
      onclick={() => {
        expanded = !expanded;
        if (expanded) requestAnimationFrame(() => searchInput?.focus());
      }}
    >
      <Search size={17} />
    </button>
    <form
      class="search"
      role="search"
      method="GET"
      action={`/${shell.workspace.slug}/${target}`}
      onsubmit={() => (expanded = false)}
    >
      <Search size={16} />
      {#key page.url.pathname}
        <input
          type="search"
          name="q"
          maxlength="100"
          bind:this={searchInput}
          placeholder={searchLabel}
          aria-label={searchLabel}
          aria-keyshortcuts="Meta+k Control+k"
          onkeydown={(event) => {
            if (event.key === "Escape") {
              expanded = false;
              searchInput?.blur();
            }
          }}
        />
      {/key}{#if scopes.length > 1}
        <SelectField
          label="Search in"
          bind:value={target}
          options={scopes.map((value) => ({
            value,
            label: value === "machines" ? "Machines" : "Services",
          }))}
        />
      {/if}
    </form>
  {/if}
  <span class="role">
    {#if shell.workspace.role === "admin"}<ShieldCheck size={15} />{/if}{shell.workspace.role}
  </span>
  <ThemeToggle />
</header>

<style>
  .topbar {
    position: sticky;
    top: 0;
    z-index: var(--z-sticky);
    display: flex;
    align-items: center;
    gap: 12px;
    height: 72px;
    padding: 0 24px;
    background: var(--bg);
    border-bottom: 1px solid var(--border);
  }
  .workspace-context,
  .icon-button,
  .role,
  .search {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    min-height: 36px;
    color: var(--text-muted);
    font-size: 13px;
  }
  .workspace-context,
  .icon-button {
    border: 0;
    background: transparent;
    border-radius: var(--radius-control);
    padding: 0 8px;
    text-decoration: none;
    cursor: pointer;
  }
  .workspace-context {
    font-weight: 600;
    color: var(--text);
    margin-left: -8px;
    max-width: 240px;
  }
  .workspace-context span {
    min-width: 0;
    text-overflow: ellipsis;
    white-space: nowrap;
    overflow: hidden;
  }
  .workspace-context :global(svg),
  .search :global(svg) {
    flex: none;
    color: var(--text-muted);
  }
  .workspace-context:hover,
  .icon-button:hover {
    background: var(--surface-strong);
  }
  .role {
    font-weight: 500;
    text-transform: capitalize;
    margin-left: auto;
  }
  .search {
    width: min(380px, 45%);
    margin-left: auto;
    border-radius: var(--radius-control);
    border: 1px solid var(--border);
    background: var(--surface);
    padding: 0 8px 0 12px;
  }
  .search:focus-within {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }
  .search input {
    min-width: 0;
    background: transparent;
    color: var(--text);
    border: 0;
    font: inherit;
  }
  .search input {
    flex: 1;
    outline: 0;
    width: 100%;
  }
  .search :global(.select-trigger) {
    width: auto;
    flex: none;
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    font-size: 13px;
    border-left: 1px solid var(--border);
    padding: 2px 4px 2px 10px;
    color: var(--text-muted);
    max-width: 46%;
  }
  .icon-button {
    display: none;
    justify-content: center;
  }
  @container (max-width:740px) {
    .role {
      display: none;
    }
    .workspace-context {
      margin-right: auto;
    }
    .search {
      width: 50%;
    }
  }
  @media (max-width: 780px) {
    .mobile-menu {
      display: inline-flex;
    }
    .topbar {
      padding: 0 12px;
      gap: 6px;
      height: 60px;
    }
  }
  @container (max-width:580px) {
    .mobile-search {
      display: inline-flex;
    }
    .search {
      display: none;
    }
    .expanded .search {
      display: flex;
      position: absolute;
      inset: 100% 12px auto;
      width: auto;
      min-height: 48px;
      box-shadow: var(--shadow-popover);
    }
  }
</style>
