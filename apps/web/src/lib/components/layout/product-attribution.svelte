<script lang="ts">
  import SiteLogo from "#lib/components/layout/site-logo.svelte";
</script>

<span class="attribution">
  <SiteLogo size={18} /><span>
    Powered by <a
      href="https://github.com/BackRunner/alphaping"
      target="_blank"
      rel="noopener noreferrer"
    >
      AlphaPing
    </a>
  </span>
</span>

<style>
  .attribution {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }
  a {
    color: inherit;
    text-decoration: none;
  }
  a:hover,
  a:focus-visible {
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
</style>
