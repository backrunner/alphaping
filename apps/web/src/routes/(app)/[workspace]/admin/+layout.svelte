<script lang="ts">
  let { children } = $props();
</script>

<div class="admin-shell">
  {@render children()}
</div>

<style>
  .admin-shell {
    width: min(100% - 48px, var(--content-admin));
    margin: 0 auto;
    padding: 24px 0 40px;
    container-type: inline-size;
    min-width: 0;
  }
  .admin-shell :global(main) {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;
    min-width: 0;
  }
  .admin-shell :global(.panel) {
    min-width: 0;
    padding: var(--panel-space, 24px);
    border: 1px solid var(--border);
    border-radius: var(--radius-panel);
    background: var(--surface);
    box-shadow: 0 2px 5px rgb(0 0 0 / 0.035);
  }
  .admin-shell :global(.panel-heading) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 20px;
  }
  .admin-shell :global(.panel-heading h2) {
    margin: 0;
    font-size: 17px;
    font-weight: 600;
  }
  .admin-shell :global(.panel-heading p) {
    margin: 4px 0 0;
    line-height: 1.5;
    font-size: 13px;
    color: var(--text-muted);
  }
  .admin-shell :global(.notice) {
    padding: 10px 12px;
    margin: 0;
    border-radius: var(--radius-control);
    font-size: 13px;
    line-height: 1.5;
    color: var(--status-healthy);
    background: var(--status-healthy-bg);
  }
  .admin-shell :global(.notice[role="alert"]) {
    color: var(--status-down);
    background: var(--status-down-bg);
  }
  @container (max-width:760px) {
    .admin-shell {
      width: calc(100% - 28px);
      padding-top: 18px;
      --panel-space: 16px;
    }
  }
  @container (max-width:420px) {
    .admin-shell {
      --panel-space: 14px;
    }
    .admin-shell :global(main) {
      gap: 14px;
    }
  }
</style>
