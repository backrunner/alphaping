<script lang="ts">
  import { AlertDialog } from "bits-ui";
  import { Trash2 } from "@lucide/svelte";
  let {
    label,
    title,
    description,
    compact = false,
  }: { label: string; title: string; description: string; compact?: boolean } = $props();
  let trigger = $state<HTMLButtonElement | null>(null);
  let open = $state(false);
  function confirm() {
    open = false;
    trigger?.form?.requestSubmit();
  }
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Trigger
    bind:ref={trigger}
    type="button"
    aria-label={compact ? title : undefined}
    {title}
    class={compact ? "delete-trigger compact" : "delete-trigger"}
  >
    <Trash2 size={15} />{#if !compact}{label}{/if}
  </AlertDialog.Trigger>
  <AlertDialog.Portal>
    <AlertDialog.Overlay class="confirm-overlay" />
    <AlertDialog.Content class="confirm-dialog">
      <AlertDialog.Title class="confirm-title">{title}</AlertDialog.Title>
      <AlertDialog.Description class="confirm-description">{description}</AlertDialog.Description>
      <div class="confirm-buttons">
        <AlertDialog.Cancel class="confirm-cancel">Cancel</AlertDialog.Cancel>
        <AlertDialog.Action class="confirm-action" onclick={confirm}>{label}</AlertDialog.Action>
      </div>
    </AlertDialog.Content>
  </AlertDialog.Portal>
</AlertDialog.Root>

<style>
  :global(.confirm-overlay) {
    position: fixed;
    inset: 0;
    z-index: var(--z-overlay);
    background: var(--overlay-backdrop);
  }
  :global(.confirm-dialog) {
    position: fixed;
    z-index: var(--z-dialog);
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: min(430px, 100% - 28px);
    max-height: 90dvh;
    overflow: auto;
    border-radius: var(--radius-panel);
    padding: 24px;
    border: 1px solid var(--border);
    box-shadow: var(--shadow-popover);
    background: var(--surface);
    color: var(--text);
  }
  :global(.confirm-title) {
    font-size: 18px;
    line-height: 1.4;
    margin: 0;
  }
  :global(.confirm-description) {
    margin: 10px 0 20px;
    font-size: 14px;
    line-height: 1.5;
    color: var(--text-muted);
  }
  .confirm-buttons {
    display: flex;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 10px;
  }
  :global(button.delete-trigger),
  .confirm-buttons :global(button) {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    justify-content: center;
    padding: 0 12px;
    min-height: 36px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-button);
    font-weight: 550;
    font-size: 13px;
    color: var(--text);
    cursor: pointer;
  }
  :global(button.delete-trigger.compact) {
    padding: 0;
    min-width: 36px;
    background: transparent;
    border-color: transparent;
    color: var(--text-muted);
  }
  :global(button.delete-trigger:hover) {
    background: var(--status-down-bg);
    color: var(--status-down);
  }
  .confirm-buttons :global(button.confirm-action) {
    background: var(--status-down);
    color: var(--surface);
    border-color: transparent;
  }
  .confirm-buttons :global(button:hover) {
    border-color: var(--text);
  }
</style>
