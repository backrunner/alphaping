<script lang="ts">
  import { monitorDraft } from "#lib/webmcp/draft.ts";
  import Disclosure from "#lib/components/ui/disclosure.svelte";
  import { page } from "$app/state";
  import { ArrowRight, Terminal, Server, Activity } from "@lucide/svelte";
  import Heading from "#lib/components/admin/page-heading.svelte";
  import DeletedResourceList from "#lib/components/admin/deleted-resource-list.svelte";
  import ServiceMonitorForm from "#lib/components/admin/service-monitor-form.svelte";
  import MachineFields from "#lib/components/machines/machine-fields.svelte";
  import BillingFields from "#lib/components/machines/billing-fields.svelte";
  import EnrollmentCommand from "#lib/components/machines/enrollment-command.svelte";
  import Button from "#lib/components/ui/button/button.svelte";
  import { saveForm } from "#lib/components/ui/save-form.ts";

  let { data, form } = $props();
  const createdMachine = $derived(form?.kind === "machine" ? form.machine : undefined);
  const service = $derived(
    form?.kind === "service" ||
      (form?.kind !== "machine" &&
        (page.url.searchParams.get("type") === "service" || page.url.hash === "#service-monitor")),
  );
  const root = $derived(`/${data.workspace}`);
</script>

<svelte:head><title>Resources · AlphaPing</title></svelte:head>

<main class:machine-created={!!createdMachine}>
  {#if !createdMachine}
    <Heading
      title="Resources"
      description="Add a machine with an Agent or monitor the availability of a service."
    />
  {/if}
  {#if createdMachine}
    <div tabindex="-1" role="status" data-action-result>
      <Heading
        title="Machine created"
        description="Run the command on the new machine to start reporting metrics."
      />
    </div>
    <EnrollmentCommand
      machineId={createdMachine.machineId}
      tokenId={createdMachine.tokenId}
      token={createdMachine.token}
      expiresAt={createdMachine.expiresAt}
      ingestOrigin={data.ingestOrigin}
      installOrigin={data.installOrigin}
      checksums={data.installerChecksums}
      manageHref={`/${data.workspace}/machines/${createdMachine.machineId}?tab=config`}
    />

    <a href={`${root}/admin?type=machine`}>Add another machine <ArrowRight size={15} /></a>
  {:else if form?.kind === "service" && form.created}
    <section class="panel complete" role="status" data-action-result>
      <h2>Service monitor created</h2>
      <a href={`${root}/services/${form.serviceId}`}>Open service <ArrowRight size={15} /></a>
      <a href={`${root}/admin?type=service`}>Add another service</a>
    </section>
  {:else}
    <div class="creation">
      <div class="panel builder">
        <nav aria-label="Monitor type">
          <a
            href="?type=machine"
            aria-current={!service ? "page" : undefined}
            data-sveltekit-reset={false}
          >
            <Server size={17} />Machine
          </a>
          <a
            href="?type=service"
            aria-current={service ? "page" : undefined}
            data-sveltekit-reset={false}
          >
            <Activity size={17} />Service
          </a>
        </nav>
        <div hidden={service}>
          <form
            method="POST"
            action="?/machine"
            use:monitorDraft={service ? null : "machine"}
            use:saveForm
            class="editor"
          >
            <MachineFields defaultInterval={data.defaultSamplingIntervalSeconds} />
            <Disclosure variant="group">
              {#snippet label()}Billing and traffic (optional){/snippet}
              <div class="fields">
                <BillingFields />
              </div>
            </Disclosure>
            {#if form?.kind === "machine" && form.message}<p role="alert" class="notice">
                {form.message}
              </p>{/if}
            <footer>
              <span class="hint">Next, install the Agent on the machine.</span>
              <Button type="submit">Create machine <ArrowRight size={15} /></Button>
            </footer>
          </form>
        </div>
        <div hidden={!service} id="service-monitor">
          <ServiceMonitorForm
            active={service}
            agents={data.agents}
            agentPagination={data.agentPagination}
            result={form}
          />
        </div>
      </div>
      <aside>
        {#if service}
          <h2><Activity size={17} />Choosing an executor</h2>
          <dl>
            <dt>Cloudflare</dt>
            <dd>Check public HTTP and TCP endpoints every 60 seconds or longer.</dd>
            <dt>Agent</dt>
            <dd>Run checks from a monitored machine. ICMP requires an Agent.</dd>
          </dl>
          {#if data.shell.navigation.services}<a href={`${root}/services`}>
              View services <ArrowRight size={14} />
            </a>{/if}
        {:else}
          <h2><Terminal size={17} />Agent installation</h2>
          <dl>
            <dt>Linux &amp; macOS</dt>
            <dd>Run the Shell command as root or with sudo.</dd>
            <dt>Windows</dt>
            <dd>Run PowerShell as Administrator.</dd>
          </dl>
          <p>The installation command contains a single-use token that expires in 15 minutes.</p>
          {#if data.shell.navigation.machines}<a href={`${root}/machines`}>
              View machines <ArrowRight size={14} />
            </a>{/if}
        {/if}
      </aside>
    </div>
  {/if}
  <DeletedResourceList resources={data.deletedResources} result={form ?? null} />
</main>

<style>
  main.machine-created {
    max-width: 960px;
    margin-inline: auto;
    width: 100%;
  }
  .machine-created > a {
    justify-self: start;
  }
  .creation {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(230px, 26%);
    align-items: start;
    gap: 32px;
  }
  nav {
    display: flex;
    align-items: center;
    gap: 24px;
    margin-bottom: 22px;
    border-bottom: 1px solid var(--border);
  }
  nav a {
    color: var(--text-muted);
    font-size: 15px;
    padding: 0 4px 14px;
    border-bottom: 2px solid transparent;
    margin-bottom: -1px;
  }
  nav a[aria-current] {
    color: var(--accent);
    border-color: currentColor;
  }
  a,
  aside h2 {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    text-decoration: none;
  }
  a {
    font-weight: 550;
    color: var(--accent);
  }
  a:hover {
    color: var(--accent-hover);
  }
  aside {
    padding: 22px 8px 0 0;
    font-size: 13px;
    line-height: 1.55;
  }
  h2 {
    font-size: 16px;
    margin: 0;
  }
  dl {
    margin: 16px 0;
  }
  dt {
    margin: 14px 0 3px;
    font-weight: 600;
  }
  dd,
  p {
    margin: 0;
    color: var(--text-muted);
  }
  aside p {
    border-top: 1px solid var(--border);
    padding-top: 14px;
    margin-bottom: 16px;
  }
  .complete {
    display: grid;
    gap: 16px;
  }
  @container (max-width:880px) {
    .creation {
      grid-template-columns: minmax(0, 1fr);
      gap: 16px;
    }
    aside {
      padding: 4px;
    }
    nav {
      gap: 16px;
    }
  }
</style>
