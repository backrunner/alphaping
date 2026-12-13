<script lang="ts">
  import type { Snippet } from "svelte";
  import SiteLogo from "#lib/components/layout/site-logo.svelte";
  import ThemeToggle from "#lib/components/layout/theme-toggle.svelte";
  import "./entry.css";
  let {
    children,
    tools,
    size = "account",
  }: { children: Snippet; tools?: Snippet; size?: "account" | "list" | "setup" } = $props();
</script>

<main class="entry">
  <div class="frame {size}">
    <header class="bar">
      <div class="brand"><SiteLogo size={34} /><strong>AlphaPing</strong></div>
      <div class="tools"><ThemeToggle />{@render tools?.()}</div>
    </header>
    <div class="entry-panel">{@render children()}</div>
  </div>
</main>

<style>
  .entry {
    min-height: 100svh;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 36px 24px max(56px, 10svh);
    background:
      radial-gradient(
        ellipse at 50% 0%,
        color-mix(in srgb, var(--accent) 6%, transparent),
        transparent 65%
      ),
      var(--bg);
  }
  .frame {
    width: min(100%, 436px);
    min-width: 0;
    margin-block: auto;
  }
  .list {
    width: min(100%, 664px);
  }
  .setup {
    width: min(100%, 884px);
    margin-block: max(0px, calc(50svh - 375px)) auto;
  }
  .bar,
  .brand,
  .tools {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .bar {
    margin: 0 3px 20px;
    justify-content: space-between;
  }
  .brand strong {
    font-size: 19px;
    letter-spacing: -0.55px;
    font-weight: 660;
  }
  .tools {
    gap: 6px;
  }
  .entry-panel {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-panel);
    box-shadow: var(--shadow-panel);
    min-width: 0;
  }
  @media (max-width: 600px) {
    .entry {
      padding: 14px 14px 36px;
    }
    .bar {
      margin: 0 1px 14px;
      gap: 4px;
    }
    .brand {
      gap: 7px;
    }
    .brand strong {
      font-size: 17px;
    }
    .tools {
      gap: 2px;
    }
    .frame:not(.account) {
      margin-block: 0;
    }
  }
  @media (max-height: 640px) {
    .entry {
      padding-block: 12px 24px;
    }
    .bar {
      margin-bottom: 10px;
    }
  }
</style>
