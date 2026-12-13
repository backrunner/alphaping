<script lang="ts">
  let {
    label,
    links,
  }: { label: string; links: readonly { href: string; name: string; active: boolean }[] } =
    $props();
</script>

<nav aria-label={label}>
  {#each links as link}
    <a
      href={link.href}
      aria-current={link.active ? "page" : undefined}
      data-sveltekit-reset={false}
    >
      {link.name}
    </a>
  {/each}
</nav>

<style>
  nav {
    display: flex;
    gap: 20px;
    border-bottom: 1px solid var(--border);
    flex-wrap: wrap;
    row-gap: 4px;
  }
  a {
    color: var(--text-muted);
    text-decoration: none;
    display: inline-flex;
    gap: 6px;
    align-items: center;
    min-height: 40px;
    font-size: 14px;
    font-weight: 550;
    border-bottom: 2px solid transparent;
    margin-bottom: -1px;
  }
  a:hover {
    color: var(--text);
  }
  a[aria-current] {
    color: var(--accent);
    border-color: currentColor;
  }
  @container (max-width:440px) {
    nav {
      gap: 14px;
    }
    a {
      font-size: 13px;
    }
  }
</style>
