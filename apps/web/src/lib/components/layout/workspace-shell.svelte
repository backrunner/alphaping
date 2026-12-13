<script lang="ts">
  import "./console-forms.css";
  import { Tooltip } from "bits-ui";
  import type { Snippet } from "svelte";
  import { navigating } from "$app/state";
  import { onMount } from "svelte";
  import type { WorkspaceShellData } from "@alphaping/db";

  import AppSidebar from "./app-sidebar.svelte";
  import AppTopbar from "./app-topbar.svelte";

  let { shell, children }: { shell: WorkspaceShellData; children: Snippet } = $props();
  let mobileNavOpen = $state(false);
  onMount(() => {
    const desktop = matchMedia("(min-width: 781px)");
    const resize = () => {
      if (desktop.matches) mobileNavOpen = false;
    };
    desktop.addEventListener("change", resize);
    return () => desktop.removeEventListener("change", resize);
  });

  $effect(() => {
    if (!mobileNavOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  });

  function openMobileNavigation(): void {
    mobileNavOpen = true;
    requestAnimationFrame(() => document.getElementById("workspace-navigation-close")?.focus());
  }

  function closeMobileNavigation(): void {
    const shouldRestoreFocus = mobileNavOpen;
    mobileNavOpen = false;
    if (shouldRestoreFocus) {
      requestAnimationFrame(() => document.getElementById("workspace-mobile-menu")?.focus());
    }
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (!mobileNavOpen) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeMobileNavigation();
      return;
    }
    if (event.key !== "Tab") return;
    const navigation = document.getElementById("workspace-navigation");
    const focusable = navigation
      ? [...navigation.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")].filter(
          (element) => element.offsetParent !== null,
        )
      : [];
    const first = focusable[0];
    const last = focusable.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

<Tooltip.Provider delayDuration={300}>
  <div class="shell">
    <AppSidebar {shell} open={mobileNavOpen} onclose={closeMobileNavigation} />
    <div class="workspace" inert={mobileNavOpen}>
      <AppTopbar {shell} menuOpen={mobileNavOpen} onmenu={openMobileNavigation} />
      <div class="workspace-content" aria-busy={!!navigating.to}>
        {#if navigating.to}<span class="loading" role="status" aria-label="Loading page"
          ></span>{/if}
        {#key shell.workspace.id}{@render children()}{/key}
      </div>
    </div>
  </div>
</Tooltip.Provider>

<style>
  .shell {
    --control-size: 36px;
    accent-color: var(--accent);
  }
  .shell :global(:is(a, button, input, summary, select, textarea, [tabindex])) {
    scroll-margin-top: 84px;
  }
  .shell :global(input::placeholder),
  .shell :global(textarea::placeholder) {
    color: var(--text-faint);
    opacity: 1;
  }
  .shell :global(:is(input, select, textarea, button):focus-visible) {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }
  .loading {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    z-index: var(--z-overlay);
    height: 2px;
    background: var(--accent);
  }
  @media (max-width: 780px), (pointer: coarse) {
    .shell {
      --control-size: 44px;
    }
  }

  .shell {
    display: grid;
    min-height: 100dvh;
    grid-template-columns: 244px minmax(0, 1fr);
  }

  .workspace,
  .workspace-content {
    container-type: inline-size;
    min-width: 0;
  }

  @media (max-width: 780px) {
    .shell {
      grid-template-columns: 1fr;
    }
  }
</style>
