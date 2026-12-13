<script lang="ts">
  import { ArrowRight, Check, CircleAlert, LogIn } from "@lucide/svelte";
  import Button from "#lib/components/ui/button/button.svelte";
  import EntryShell from "#lib/components/entry/entry-shell.svelte";
  import SecretField from "#lib/components/entry/secret-field.svelte";
  import { entrySubmit } from "#lib/components/entry/entry-submit.ts";
  let { data, form } = $props();
  let pending = $state(false);
  const invite = $derived(data.invitation);
  const mismatch = $derived(data.authenticated && !invite.recipientMatchesAuthenticatedEmail);
</script>

<svelte:head><title>Workspace invitation · AlphaPing</title></svelte:head>
<EntryShell>
  <section class="sheet" aria-labelledby="invite-title">
    <header>
      <h1 id="invite-title">Join {invite.workspaceName}</h1>
      <p class="lead">
        {invite.emailHint} · {invite.role === "admin" ? "Administrator" : "Member"}
      </p>
    </header>
    {#if invite.expired}
      <div class="notice" role="alert">
        <CircleAlert size={17} />
        <div>
          <strong>Invitation expired</strong>
          <p>Ask a workspace administrator for a new link.</p>
        </div>
      </div>
      <a class="link" href="/login">Sign in <ArrowRight size={15} /></a>
    {:else if !data.authenticated && invite.existingAccount}
      <div class="notice">
        <div>
          <strong>Account found</strong>
          <p>Sign in with the invited email to continue.</p>
        </div>
      </div>
      <a class="signin" href={`/login?returnTo=${encodeURIComponent(data.invitePath)}`}>
        Sign in <ArrowRight size={16} />
      </a>
    {:else}
      <form
        class="stack"
        method="POST"
        aria-busy={pending}
        use:entrySubmit={{ busy: (value) => (pending = value) }}
      >
        {#if mismatch}
          <input type="hidden" name="intent" value="switch-account" />
          <div class="notice">
            <CircleAlert size={17} />
            <div>
              <strong>Different account signed in</strong>
              <p>{data.authenticatedEmail}</p>
              <p>Sign in with the invited email to continue.</p>
            </div>
          </div>
        {:else if data.authenticated}
          <div class="notice">
            <Check size={17} />
            <div>
              <strong>Signed in</strong>
              <p>{data.authenticatedEmail}</p>
            </div>
          </div>
        {:else}
          <label class="field">
            <span>Name</span><input
              name="name"
              required
              minlength="2"
              maxlength="80"
              autocomplete="name"
            />
          </label>
          <SecretField kind="new" />
        {/if}
        {#if form?.message}<p class="notice" role="alert" tabindex="-1">
            <CircleAlert size={17} />{form.message}
          </p>{/if}
        <Button type="submit" disabled={pending} class="wide-action">
          {#if pending}Please wait…{:else if mismatch}<LogIn size={16} /> Switch account{:else if data.authenticated}Accept
            invitation <ArrowRight size={16} />{:else}Create account <ArrowRight size={16} />{/if}
        </Button>
      </form>
    {/if}
  </section>
</EntryShell>

<style>
  .signin {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 570;
    min-height: 44px;
    border-radius: var(--radius-control);
    text-decoration: none;
  }
  .signin:hover {
    background: var(--accent-hover);
  }
</style>
