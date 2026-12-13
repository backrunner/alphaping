<script lang="ts">
  import { enhance } from "$app/forms";
  import { refreshAll } from "$app/navigation";
  import type { Snippet } from "svelte";
  import Button from "#lib/components/ui/button/button.svelte";
  let {
    action,
    label = "Save",
    name,
    primary = false,
    children,
  }: {
    action: string;
    label?: string;
    name?: string;
    primary?: boolean;
    children: Snippet;
  } = $props();
  let saving = $state(false);
  let saved = $state(false);
  let message = $state("");
  function editing() {
    saved = false;
    message = "";
  }
</script>

<form
  method="POST"
  {action}
  class:primary
  aria-busy={saving}
  oninput={editing}
  use:enhance={({ cancel }) => {
    if (saving) {
      cancel();
      return;
    }
    editing();
    saving = true;
    return async ({ result, update }) => {
      try {
        if (result.type === "failure") {
          message = String(result.data?.message ?? "Could not save changes.");
        } else if (result.type === "success") {
          await refreshAll();
          saved = true;
        } else await update();
      } finally {
        saving = false;
      }
    };
  }}
>
  <fieldset disabled={saving}>
    {@render children()}
    <Button
      type="submit"
      variant={primary ? "primary" : "secondary"}
      aria-label={saving ? "Saving…" : saved ? "Saved" : (name ?? label)}
      disabled={saving}
    >
      {saving ? "Saving…" : saved ? "Saved" : label}
    </Button>
  </fieldset>
  {#if message}<p role="alert">{message}</p>{/if}
  <span class="sr" role="status">{saved ? "Changes saved" : ""}</span>
</form>

<style>
  form {
    min-width: 0;
  }
  fieldset {
    margin: 0;
    padding: 0;
    min-width: 0;
    border: 0;
    display: flex;
    align-items: flex-end;
    justify-content: flex-end;
    gap: 10px;
  }
  fieldset :global(.button) {
    min-width: 72px;
    font-size: 13px;
  }
  .primary fieldset {
    display: block;
    text-align: right;
  }
  .primary fieldset > :global(div) {
    text-align: left;
  }
  p {
    font-size: 13px;
    color: var(--status-down);
    margin: 6px 0 0;
    overflow-wrap: anywhere;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  @container (max-width:720px) {
    fieldset {
      flex-wrap: wrap;
      justify-content: flex-start;
    }
    fieldset :global(label) {
      flex: 1 1 110px;
    }
    fieldset :global(.button) {
      flex: 0 0 auto;
    }
  }
</style>
