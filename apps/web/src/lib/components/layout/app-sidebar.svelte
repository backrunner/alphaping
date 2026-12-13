<script lang="ts">
  import SiteLogo from "#lib/components/layout/site-logo.svelte";
  import { page } from "$app/state";
  import {
    Activity,
    BellRing,
    CircleGauge,
    Database,
    FileClock,
    LogOut,
    Palette,
    PlusCircle,
    Server,
    Siren,
    Users,
    X,
  } from "@lucide/svelte";
  import type { WorkspaceShellData } from "@alphaping/db";

  let { shell, open, onclose }: { shell: WorkspaceShellData; open: boolean; onclose: () => void } =
    $props();

  const rootPath = $derived(`/${shell.workspace.slug}`);

  const monitoring = $derived([
    { path: "", label: "Overview", icon: CircleGauge },
    ...(shell.navigation.machines ? [{ path: "/machines", label: "Machines", icon: Server }] : []),
    ...(shell.navigation.services
      ? [{ path: "/services", label: "Services", icon: Activity }]
      : []),
    { path: "/incidents", label: "Incidents", icon: Siren },
  ]);
  const administration = [
    { path: "/admin", label: "Resources", icon: PlusCircle },
    { path: "/admin/access", label: "Members & access", icon: Users },
    { path: "/admin/settings", label: "Data & visibility", icon: Database },
    { path: "/admin/appearance", label: "Appearance", icon: Palette },
    { path: "/admin/notifications", label: "Notifications", icon: BellRing },
    { path: "/admin/audit", label: "Audit log", icon: FileClock },
  ];
</script>

{#if open}<button class="backdrop" aria-label="Close navigation" tabindex="-1" onclick={onclose}
  ></button>{/if}

<aside id="workspace-navigation" class:open class="sidebar">
  <div class="brand">
    <SiteLogo size={36} /><strong>AlphaPing</strong>
    <button
      id="workspace-navigation-close"
      class="close"
      title="Close navigation"
      aria-label="Close navigation"
      onclick={onclose}
    >
      <X size={16} />
    </button>
  </div>

  {#each [{ name: "Monitoring", items: monitoring }, ...(shell.navigation.developer ? [{ name: "Admin", items: administration }] : [])] as group}
    <nav aria-label={group.name}>
      <span class="group-label">{group.name}</span>
      {#each group.items as item (item.path)}
        {@const href = rootPath + item.path}
        {@const active =
          page.url.pathname === href ||
          (item.path !== "" && item.path !== "/admin" && page.url.pathname.startsWith(href + "/"))}
        <a aria-current={active ? "page" : undefined} {href} onclick={onclose}>
          <item.icon size={17} strokeWidth={1.75} />{item.label}
        </a>
      {/each}
    </nav>
  {/each}
  <nav class="sidebar__bottom" aria-label="Account">
    <form method="POST" action={`${rootPath}?/logout`}>
      <button><LogOut size={16} />Sign out</button>
    </form>
  </nav>
</aside>

<style>
  .sidebar {
    position: sticky;
    top: 12px;
    z-index: var(--z-sticky);
    display: flex;
    height: calc(100dvh - 24px);
    overflow-y: auto;
    overscroll-behavior: contain;
    flex-direction: column;
    padding: 6px 10px 12px;
    margin: 12px 0 12px 12px;
    border: 1px solid var(--border);
    border-radius: var(--radius-panel);
    box-shadow: var(--shadow-card);
    background: var(--surface);
  }

  .brand {
    display: flex;
    min-height: 64px;
    align-items: center;
    gap: 10px;
    padding: 0 var(--space-2);
  }

  .brand strong {
    font-size: 17px;
  }

  .close {
    display: none;
    width: 28px;
    height: 28px;
    margin-left: auto;
    place-items: center;
    border: 0;
    border-radius: var(--radius-button);
    color: var(--text-muted);
    background: transparent;
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .close:hover {
    color: var(--text);
    background: var(--surface-subtle);
  }

  nav {
    display: grid;
    gap: 3px;
    padding-bottom: 16px;
  }
  .group-label {
    font-size: 12px;
    font-weight: 550;
    color: var(--text-faint);
    padding: 12px 10px 5px;
  }
  nav + nav {
    border-top: 1px solid var(--border);
  }

  nav a,
  nav button {
    display: flex;
    width: 100%;
    height: 38px;
    align-items: center;
    gap: 10px;
    padding: 0 var(--space-2);
    border: 0;
    border-radius: var(--radius-button);
    color: var(--text-muted);
    background: transparent;
    font: inherit;
    font-size: var(--text-base);
    font-weight: 500;
    text-decoration: none;
    cursor: pointer;
    transition:
      background-color 120ms ease,
      color 120ms ease,
      box-shadow 120ms ease;
  }

  nav a:hover,
  nav button:hover {
    color: var(--text);
    background: var(--surface-subtle);
  }

  nav a[aria-current] {
    color: var(--accent);
    background: var(--accent-soft);
    box-shadow: none;
    font-weight: 620;
  }

  nav a[aria-current]:hover {
    background: color-mix(in srgb, var(--accent) 13%, transparent);
  }

  .sidebar__bottom {
    padding: 10px 0 0;
    margin-top: auto;
  }

  .backdrop {
    display: none;
  }

  @media (max-width: 780px) {
    .sidebar {
      position: fixed;
      top: 0;
      left: 0;
      margin: 0;
      height: 100dvh;
      border-radius: 0 var(--radius-panel) var(--radius-panel) 0;
      z-index: var(--z-dialog);
      visibility: hidden;
      translate: -100% 0;
      width: min(300px, calc(100vw - 48px));
      padding-bottom: max(var(--space-3), env(safe-area-inset-bottom));
      box-shadow: var(--navigation-shadow);
      transition:
        translate 140ms ease,
        visibility 0s linear 140ms;
    }

    .sidebar.open {
      visibility: visible;
      translate: 0 0;
      transition-delay: 0s;
    }

    .close {
      display: grid;
    }

    .backdrop {
      position: fixed;
      inset: 0;
      z-index: var(--z-overlay);
      display: block;
      border: 0;
      background: var(--overlay-backdrop);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .sidebar {
      transition: none;
    }
  }
</style>
