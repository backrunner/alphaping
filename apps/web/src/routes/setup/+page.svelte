<script lang="ts">
  import Disclosure from "#lib/components/ui/disclosure.svelte";
  import { refreshAll } from "$app/navigation";
  import { tick } from "svelte";
  import {
    ArrowLeft,
    ArrowRight,
    Check,
    CheckCircle2,
    CircleAlert,
    RefreshCw,
    Server,
    Activity,
  } from "@lucide/svelte";
  import Button from "#lib/components/ui/button/button.svelte";
  import EntryShell from "#lib/components/entry/entry-shell.svelte";
  import SecretField from "#lib/components/entry/secret-field.svelte";
  import WorkspaceIdentity from "#lib/components/entry/workspace-identity.svelte";
  import WorkspaceDefaults from "#lib/components/entry/workspace-defaults.svelte";
  import { entrySubmit } from "#lib/components/entry/entry-submit.ts";
  import "./setup.css";

  let { data, form } = $props();
  const steps = ["Environment", "Setup token", "Administrator", "Workspace", "Review"];
  let step = $derived(Number(form?.step ?? 1));
  let message = $derived(form?.message);
  let setupForm = $state<HTMLFormElement>();
  let reviewing = $state(false);
  let pending = $state(false);
  let checking = $state(false);
  let administratorName = $state("");
  let administratorEmail = $state("");
  let workspaceName = $state("Operations");
  let workspaceSlug = $state("operations");

  const checks = $derived(data.environment?.checks ?? []);
  const ready = $derived(!!data.environment?.ready);
  const passed = $derived(checks.filter((check) => check.ready).length);
  async function goTo(index: number) {
    if (pending || checking) return;
    message = undefined;
    step = index;
    if (index === steps.length || index < 2) reviewing = false;
    await tick();
    setupForm?.querySelector<HTMLElement>(`[data-step="${step}"] h2`)?.focus();
  }
  function next() {
    if (!setupForm || !ready || step >= steps.length) return;
    const fields = setupForm.querySelectorAll<HTMLInputElement>(`[data-step="${step}"] input`);
    for (const field of fields) {
      if (!field.reportValidity()) return;
    }
    void goTo(reviewing ? steps.length : step + 1);
  }
  async function recheck() {
    checking = true;
    message = undefined;
    try {
      await refreshAll();
    } catch {
      message = "Could not refresh checks. Check your connection and try again.";
    } finally {
      checking = false;
    }
  }
</script>

<svelte:head>
  <title>{data.installed ? "Initialization complete" : "Set up"} · AlphaPing</title>
</svelte:head>

<EntryShell size={data.installed ? "list" : "setup"}>
  {#if data.installed}
    <section class="sheet setup-done">
      <header>
        <CheckCircle2 size={32} aria-hidden="true" />
        <h1>Initialization complete</h1>
        <p class="lead">Sign in with your administrator account to start monitoring.</p>
      </header>
      <div class="destinations">
        <a href="/login?returnTo=%2Fworkspaces%3Fadd%3Dmachine">
          <Server size={21} />
          <div>
            <strong>Add first machine</strong><span class="hint">
              Install an Agent to track host metrics.
            </span>
          </div>
          <ArrowRight size={17} />
        </a>
        <a href="/login?returnTo=%2Fworkspaces%3Fadd%3Dservice">
          <Activity size={21} />
          <div>
            <strong>Add service monitor</strong><span class="hint">
              Check an HTTP, TCP or ICMP endpoint.
            </span>
          </div>
          <ArrowRight size={17} />
        </a>
      </div>
      <a class="link" href="/login">Go to dashboard <ArrowRight size={15} /></a>
    </section>
  {:else}
    <div class="setup-flow">
      <aside>
        <h1>Set up AlphaPing</h1>
        <nav aria-label="Initialization progress">
          <ol>
            {#each steps as label, index}
              {@const position = index + 1}
              <li
                class:current={step === position}
                class:done={step > position}
                aria-current={step === position ? "step" : undefined}
              >
                {#if position < step}
                  <button
                    type="button"
                    disabled={pending || checking}
                    onclick={() => goTo(position)}
                  >
                    <span><Check size={15} /></span>{label}
                  </button>
                {:else}
                  <div><span>{position}</span>{label}</div>
                {/if}
              </li>
            {/each}
          </ol>
          <div class="compact">
            <span>Step {step} of {steps.length} · {steps[step - 1]}</span>
            <div>
              {#each steps as _, index}<span class:filled={index < step}></span>{/each}
            </div>
          </div>
        </nav>
      </aside>
      <form
        method="POST"
        bind:this={setupForm}
        aria-busy={pending || checking}
        use:entrySubmit={{
          busy: (value) => (pending = value),
          before: () => {
            if (step === steps.length) return ready;
            next();
            return false;
          },
          failed: (response) => {
            if (response?.step === 1 || response?.installed) void refreshAll();
            else if (response?.step === 2 || response?.step === 3 || response?.step === 4)
              reviewing = true;
          },
        }}
        oninvalidcapture={(event) => {
          if (event.target instanceof HTMLInputElement) {
            const panel = event.target.closest<HTMLElement>("[data-step]");
            if (panel?.hidden) {
              event.preventDefault();
              const input = event.target;
              void goTo(Number(panel.dataset.step)).then(() => input.reportValidity());
            }
          }
        }}
      >
        {#if message}<p class="notice" tabindex="-1" role="alert">
            <CircleAlert size={17} />{message}
          </p>{/if}
        <section data-step="1" hidden={step !== 1}>
          <header>
            <h2 tabindex="-1">Environment checks</h2>
            <p class="lead" role="status">
              {checking
                ? "Checking deployment…"
                : ready
                  ? `All ${passed} checks passed. You can continue.`
                  : `${passed} of ${checks.length} checks passed. Resolve the issues below, then check again.`}
            </p>
          </header>
          <ul class="checks">
            {#each checks as check}
              <li class:failed={!check.ready}>
                <div>
                  <strong>{check.label}</strong>{#if !check.ready}<p class="hint">
                      {check.detail}
                    </p>{/if}
                </div>
                <span>
                  {#if check.ready}<CheckCircle2 size={16} />Ready{:else}<CircleAlert
                      size={16}
                    />Fix required{/if}
                </span>
              </li>
            {/each}
          </ul>
          {#if passed > 0}
            <div class="check-details">
              <Disclosure variant="compact">
                {#snippet label()}Passed check details{/snippet}
                {#each checks.filter((check) => check.ready) as check}<p class="hint">
                    <strong>{check.label}</strong> · {check.detail}
                  </p>{/each}
              </Disclosure>
            </div>
          {/if}
        </section>
        <section data-step="2" hidden={step !== 2}>
          <header>
            <h2 tabindex="-1">Enter the setup token</h2>
            <p class="lead">
              Use the value of <code>SETUP_TOKEN</code> configured for your Web Worker.
            </p>
          </header>
          <SecretField kind="token" active={step === 2} />
          <p class="hint">
            The token is checked when you submit the final step. It won’t be saved in your browser
            storage.
          </p>
        </section>
        <section data-step="3" hidden={step !== 3}>
          <header>
            <h2 tabindex="-1">Create the administrator</h2>
            <p class="lead">Use this account to sign in and invite your team.</p>
          </header>
          <label class="field">
            <span>Administrator name</span><input
              name="name"
              required
              minlength="2"
              maxlength="80"
              autocomplete="name"
              pattern=".*\S.*\S.*"
              bind:value={administratorName}
            />
          </label>
          <label class="field">
            <span>Email address</span><input
              type="email"
              name="email"
              required
              maxlength="254"
              placeholder="you@example.com"
              autocomplete="email"
              pattern=".+@.+\..+"
              bind:value={administratorEmail}
            />
          </label>
          <SecretField kind="new" active={step === 3} />
        </section>
        <section data-step="4" hidden={step !== 4}>
          <header>
            <h2 tabindex="-1">Name your workspace</h2>
            <p class="lead">Group machines, services and team members in one place.</p>
          </header>
          <WorkspaceIdentity setup bind:name={workspaceName} bind:slug={workspaceSlug} />
        </section>
        <section data-step="5" hidden={step !== 5}>
          <header>
            <h2 tabindex="-1">Review and initialize</h2>
            <p class="lead">You can change these monitoring defaults later.</p>
          </header>
          <dl class="review">
            <div>
              <dt>Administrator</dt>
              <dd>{administratorName}<span class="hint">{administratorEmail}</span></dd>
              <dd>
                <button
                  type="button"
                  class="link"
                  onclick={() => {
                    reviewing = true;
                    void goTo(3);
                  }}
                  aria-label="Edit administrator"
                >
                  Edit
                </button>
              </dd>
            </div>
            <div>
              <dt>Workspace</dt>
              <dd>{workspaceName}<span class="hint">/{workspaceSlug}</span></dd>
              <dd>
                <button
                  type="button"
                  class="link"
                  onclick={() => {
                    reviewing = true;
                    void goTo(4);
                  }}
                  aria-label="Edit workspace"
                >
                  Edit
                </button>
              </dd>
            </div>
          </dl>
          <WorkspaceDefaults />
        </section>
        <footer class="footer">
          <noscript>
            {#if ready}<button type="submit" class="button native-submit">
                Initialize deployment
              </button>{:else}<a class="link" href="/setup">Check again</a>{/if}
          </noscript>
          {#if step > 1}<Button
              type="button"
              variant="secondary"
              disabled={pending}
              onclick={() => goTo(step - 1)}
            >
              <ArrowLeft size={16} />Back
            </Button>{/if}
          {#if step === 1 && !ready}
            <Button type="button" onclick={recheck} disabled={checking}>
              <RefreshCw size={16} />{checking ? "Checking…" : "Check again"}
            </Button>
          {:else if step < steps.length}
            <Button type="submit" formnovalidate disabled={checking}>
              {reviewing ? "Review" : "Continue"}
              <ArrowRight size={16} />
            </Button>
          {:else}
            <Button type="submit" disabled={pending || !ready}>
              {pending ? "Initializing…" : "Initialize deployment"}
            </Button>
          {/if}
        </footer>
      </form>
    </div>
  {/if}
</EntryShell>
