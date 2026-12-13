<script lang="ts">
  import { Eye, EyeOff } from "@lucide/svelte";
  let { kind, active = true }: { kind: "current" | "new" | "token"; active?: boolean } = $props();
  const token = $derived(kind === "token");
  const label = $derived(token ? "Setup token" : "Password");
  const id = $derived(token ? "setup-token" : "account-password");
  let visible = $state(false);
  $effect(() => {
    if (!active) visible = false;
  });
  let capsLock = $state(false);
  function checkCaps(event: KeyboardEvent) {
    capsLock = event.getModifierState("CapsLock");
  }
</script>

<div class="field">
  <label for={id}>{label}</label>
  <div class="secret">
    <input
      {id}
      type={visible ? "text" : "password"}
      name={token ? "token" : "password"}
      required
      minlength={token ? 20 : kind === "new" ? 12 : undefined}
      maxlength={token ? 512 : 128}
      autocomplete={token ? "off" : kind === "new" ? "new-password" : "current-password"}
      aria-describedby={kind === "new" ? id + "-hint" : undefined}
      autocapitalize="none"
      spellcheck="false"
      onkeydown={checkCaps}
      onkeyup={checkCaps}
      onblur={() => (capsLock = false)}
    />
    <button
      type="button"
      aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
      title={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
      onclick={() => (visible = !visible)}
    >
      {#if visible}<EyeOff size={18} />{:else}<Eye size={18} />{/if}
    </button>
  </div>
  {#if kind === "new"}<span class="hint" id={id + "-hint"}>Use 12 to 128 characters.</span>{/if}
  {#if capsLock}<span class="caps" role="status">Caps Lock is on.</span>{/if}
</div>

<style>
  .secret {
    position: relative;
  }
  .secret input:not([type="hidden"]) {
    padding-right: 48px;
  }
  button {
    position: absolute;
    inset: 0 0 0 auto;
    width: 44px;
    border: 0;
    background: transparent;
    color: var(--text-muted);
    display: grid;
    place-items: center;
    border-radius: var(--radius-control);
    cursor: pointer;
  }
  button:hover {
    color: var(--accent);
  }
  .caps {
    font-size: 13px;
    color: var(--status-degraded);
  }
  @media (scripting: none) {
    button {
      display: none;
    }
  }
</style>
