<script lang="ts">
  import { ArrowRight, CircleAlert } from "@lucide/svelte";
  import EntryShell from "#lib/components/entry/entry-shell.svelte";
  import SecretField from "#lib/components/entry/secret-field.svelte";
  import { entrySubmit } from "#lib/components/entry/entry-submit.ts";
  import Button from "#lib/components/ui/button/button.svelte";

  let { data, form } = $props();
  let pending = $state(false);
  let message = $derived(form?.message);
  const hint = $derived(
    data.returnTo.startsWith("/invite/")
      ? "Use the email address that received the invitation."
      : data.returnTo === "/workspaces?add=machine"
        ? "Sign in as an administrator to add your first machine."
        : data.returnTo === "/workspaces?add=service"
          ? "Sign in as an administrator to add a service monitor."
          : "Use your AlphaPing account to continue.",
  );
</script>

<svelte:head><title>Sign in · AlphaPing</title></svelte:head>
<EntryShell>
  <section class="sheet" aria-labelledby="login-title">
    <header>
      <h1 id="login-title">Sign in</h1>
      <p class="lead">{hint}</p>
    </header>
    <form
      method="POST"
      class="stack"
      aria-busy={pending}
      use:entrySubmit={{ busy: (value) => (pending = value) }}
      oninput={() => (message = undefined)}
    >
      <input type="hidden" name="returnTo" value={data.returnTo} />
      <label class="field">
        <span>Email address</span><input
          type="email"
          name="email"
          maxlength="254"
          autocomplete="username"
          autocapitalize="none"
          spellcheck="false"
          placeholder="you@example.com"
          required
        />
      </label>
      <SecretField kind="current" />
      {#if message}<p class="notice" role="alert" tabindex="-1">
          <CircleAlert size={17} />{message}
        </p>{/if}
      <Button type="submit" class="wide-action" disabled={pending}>
        {#if pending}Signing in…{:else}Sign in <ArrowRight size={17} />{/if}
      </Button>
    </form>
    {#if !data.returnTo.startsWith("/invite/")}<p class="hint">
        Need access? Ask your workspace administrator for an invitation.
      </p>{/if}
  </section>
</EntryShell>
