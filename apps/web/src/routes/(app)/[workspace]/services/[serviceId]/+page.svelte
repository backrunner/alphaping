<script lang="ts">
  import { validity } from "#lib/components/ui/validity.ts";
  import { registerTools, snapshot } from "#lib/webmcp/registry.ts";
  import { serviceStatus } from "#lib/webmcp/snapshots.ts";
  import {
    ArrowLeft,
    CalendarClock,
    ExternalLink,
    Globe2,
    LockKeyhole,
    Save,
  } from "@lucide/svelte";

  import ServiceCheckForm from "#lib/components/services/service-check-form.svelte";
  import ServiceCheckList from "#lib/components/services/service-check-list.svelte";
  import ServiceEvents from "#lib/components/services/service-events.svelte";
  import ServiceHistoryPanel from "#lib/components/services/service-history-panel.svelte";
  import ServiceSummary from "#lib/components/services/service-summary.svelte";
  import StatusLabel from "#lib/components/status/status-label.svelte";
  import Button from "#lib/components/ui/button/button.svelte";
  import ConfirmAction from "#lib/components/ui/confirm-action.svelte";
  import { formatLocalDateTimeInput, localDateTime } from "#lib/utils/format.ts";

  let { data, form } = $props();
  let maintenanceUntil = $state("");
  const maintenance = $derived(localDateTime(maintenanceUntil));

  $effect(() => {
    const target = data.service.maintenanceUntil;
    maintenanceUntil = formatLocalDateTimeInput(target);
  });

  $effect(() =>
    registerTools([
      snapshot(
        "alphaping_service_status",
        "Read service health and checks on the current page. Timestamps are epoch ms.",
        () => serviceStatus(data),
      ),
    ]),
  );
</script>

<svelte:head><title>{data.service.name} · {data.workspace.name}</title></svelte:head>

{#key `${data.workspace.id}:${data.service.id}`}
  <main>
    <header class="page-header">
      <div class="heading">
        <a href={`/${data.workspace.slug}/services`}><ArrowLeft size={14} />Services</a>
        <div class="title-row">
          <h1>{data.service.name}</h1>
          <StatusLabel status={data.service.state} />
        </div>
        {#if data.service.description}<p>{data.service.description}</p>{/if}
      </div>

      <div class="header-actions">
        {#if data.publicAccess}
          <a
            class="status-link"
            href={`/status/${data.workspace.slug}`}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={14} />View status page
          </a>
        {/if}
        {#if data.workspace.role === "admin"}
          <form method="POST" action="?/visibility">
            <input
              type="hidden"
              name="visibility"
              value={data.publicAccess ? "private" : "public"}
            />
            <Button type="submit" variant="secondary">
              {#if data.publicAccess}<LockKeyhole size={14} />Make private{:else}<Globe2
                  size={14}
                />Publish{/if}
            </Button>
          </form>
        {/if}
        {#if data.service.canManage}
          <form method="POST" action="?/delete">
            <ConfirmAction
              label="Delete service"
              title={`Delete ${data.service.name}?`}
              description="Monitoring will stop. You can restore this service during the recovery window."
            />
          </form>
        {/if}
      </div>
    </header>

    {#if form?.message}<p class="form-message form-message--error" role="alert">
        {form.message}
      </p>{:else if form?.updated}<p class="form-message" role="status">
        Visibility updated.
      </p>{:else if form?.maintenanceUpdated}<p class="form-message" role="status">
        Maintenance window updated.
      </p>{/if}

    {#if data.service.canManage}
      <section class="maintenance">
        <div><CalendarClock size={16} /><span>Maintenance window</span></div>
        <form method="POST" action="?/maintenance">
          <label>
            <span>Suppress normal alerts until</span><input
              type="datetime-local"
              name="maintenanceUntil"
              bind:value={maintenanceUntil}
              use:validity={maintenance.error}
            />
          </label>
          <input type="hidden" name="timezoneOffsetMinutes" value={maintenance.offset} />
          <Button type="submit" variant="secondary"><Save size={13} />Save</Button>
        </form>
      </section>
    {/if}

    <ServiceSummary service={data.service} />
    <ServiceHistoryPanel endpoint={`/${data.workspace.slug}/services/${data.service.id}/history`} />
    <ServiceCheckList
      checks={data.checks}
      checkPagination={data.checkPagination}
      activeCheckCount={data.service.checkCount}
      canManage={data.service.canManage}
      result={form ?? null}
      historyBase={`/${data.workspace.slug}/services/${data.service.id}/checks`}
      pageBase={`/${data.workspace.slug}/services/${data.service.id}`}
    />
    {#if data.service.canManage}
      <ServiceCheckForm
        agents={data.checkAgents.agents}
        agentPagination={data.checkAgents.pagination}
        result={form ?? null}
      />
    {/if}
    <ServiceEvents events={data.events} />
  </main>
{/key}

<style>
  main {
    width: min(100% - 24px, var(--content-wide));
    margin: 0 auto;
    padding: var(--space-6) 0 var(--space-8);
  }

  .page-header {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-4);
    padding-bottom: var(--space-4);
    border-bottom: 1px solid var(--border);
  }

  .heading {
    min-width: 0;
  }

  .heading > a,
  .status-link {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-xs);
    text-decoration: none;
  }

  .heading > a:hover,
  .status-link:hover {
    color: var(--accent);
  }

  .title-row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }

  h1,
  p {
    margin: 0;
  }

  h1 {
    min-width: 0;
    flex: 1;
    overflow: hidden;
    font-size: var(--text-xl);
    font-weight: 600;
    line-height: var(--leading-xl);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .heading p {
    max-width: 68ch;
    margin-top: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .header-actions {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--space-2);
  }

  .form-message {
    margin-top: var(--space-3);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-control);
    color: var(--status-healthy);
    background: var(--status-healthy-bg);
    font-size: var(--text-sm);
  }

  .form-message--error {
    color: var(--status-down);
    background: var(--status-down-bg);
  }

  .maintenance {
    display: flex;
    min-height: 58px;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    padding-block: var(--space-3);
    border-bottom: 1px solid var(--border);
  }

  .maintenance > div,
  .maintenance form {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .maintenance > div {
    color: var(--text);
    font-size: var(--text-sm);
    font-weight: 620;
  }

  .maintenance > div :global(svg) {
    color: var(--text-muted);
  }

  .maintenance label > span {
    display: block;
    margin-bottom: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  .maintenance input {
    height: var(--control-size);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-control);
    color: var(--text);
    background: var(--surface);
    font: inherit;
    font-size: var(--text-sm);
  }

  .maintenance input:focus {
    border-color: var(--accent);
    outline: none;
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent);
  }

  @container (max-width: 640px) {
    .page-header {
      align-items: flex-start;
      flex-direction: column;
    }

    .heading {
      width: 100%;
    }

    .header-actions {
      width: 100%;
      justify-content: space-between;
    }

    .header-actions form:only-child {
      margin-left: auto;
    }

    .maintenance {
      align-items: flex-start;
      flex-direction: column;
    }
  }

  @container (max-width: 420px) {
    .header-actions {
      align-items: stretch;
      flex-direction: column;
    }

    .header-actions form:only-child {
      margin-left: 0;
    }

    .maintenance form {
      width: 100%;
      align-items: stretch;
      flex-direction: column;
    }

    .maintenance input {
      width: 100%;
    }
  }

  @container (max-width: 340px) {
    .title-row {
      align-items: flex-start;
      flex-direction: column;
      gap: var(--space-2);
    }

    .title-row h1 {
      width: 100%;
      flex: none;
    }
  }
</style>
