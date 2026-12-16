<script lang="ts">
  import MachineName from "#lib/components/machines/machine-name.svelte";
  import { registerTools, snapshot } from "#lib/webmcp/registry.ts";
  import { machineStatus } from "#lib/webmcp/snapshots.ts";
  import { ArrowLeft } from "@lucide/svelte";
  import { Tabs } from "bits-ui";
  import type { LiveViewerSnapshot } from "@alphaping/contracts";
  import type { DashboardMachine } from "@alphaping/db";

  import AgentUpdateControls from "#lib/components/machines/agent-update-controls.svelte";
  import MachineBilling from "#lib/components/machines/machine-billing.svelte";
  import BillingSummary from "#lib/components/machines/billing-summary.svelte";
  import MachineConfig from "#lib/components/machines/machine-config.svelte";
  import MachineContainers from "#lib/components/machines/machine-containers.svelte";
  import MachineEvents from "#lib/components/machines/machine-events.svelte";
  import MachineEnrollment from "#lib/components/machines/machine-enrollment.svelte";
  import MachineLive from "#lib/components/machines/machine-live.svelte";
  import MachineOverview from "#lib/components/machines/machine-overview.svelte";
  import MachineProbes from "#lib/components/machines/machine-probes.svelte";
  import StatusLabel from "#lib/components/status/status-label.svelte";

  import {
    mergeMachineDurableFallback,
    mergeMachineLiveSnapshot,
  } from "#lib/state/machine-live.ts";
  import ConfirmAction from "#lib/components/ui/confirm-action.svelte";
  import { formatRelativeTime } from "#lib/utils/format.ts";

  let { data, form } = $props();
  function initialTab(detail: typeof data): "overview" | "config" | "billing" {
    if (
      detail.canManage &&
      (form?.kind === "billing" || (!form && detail.requestedTab === "billing"))
    )
      return "billing";
    return detail.canManage &&
      (form?.kind === "machineConfig" ||
        form?.kind === "enrollment" ||
        form?.command !== undefined ||
        detail.requestedTab === "config")
      ? "config"
      : "overview";
  }

  let activeTab = $derived<"overview" | "probes" | "containers" | "events" | "config" | "billing">(
    initialTab(data),
  );
  let currentLatest = $derived<DashboardMachine>(data.latest);
  const deleteError = $derived(form?.kind === "delete" && "message" in form ? form.message : null);

  const tabs = $derived([
    { id: "overview" as const, label: "Overview" },
    { id: "probes" as const, label: "Probes" },
    ...(data.machine.containersEnabled ? [{ id: "containers" as const, label: "Containers" }] : []),
    { id: "events" as const, label: "Events" },
    ...(data.canManage
      ? [
          { id: "billing" as const, label: "Billing" },
          { id: "config" as const, label: "Config" },
        ]
      : []),
  ]);

  function applyLiveSnapshot(snapshot: LiveViewerSnapshot) {
    currentLatest = mergeMachineLiveSnapshot(
      currentLatest,
      snapshot,
      data.machine.maintenanceUntil,
    );
  }

  function applyDurableFallback(latest: DashboardMachine) {
    if (latest.id !== data.machine.id) return;
    currentLatest = mergeMachineDurableFallback(currentLatest, latest);
  }

  $effect(() =>
    registerTools([
      snapshot(
        "alphaping_machine_status",
        "Read the displayed machine metrics. Check observedAt (epoch ms) for freshness.",
        () => machineStatus(currentLatest),
      ),
    ]),
  );
</script>

<svelte:head><title>{data.machine.name} · {data.workspace.name}</title></svelte:head>

{#key `${data.workspace.id}:${data.machine.id}`}
  <main>
    <header class="page-header">
      <a href={`/${data.workspace.slug}/machines`}><ArrowLeft size={14} />Machines</a>
      <div class="title-row">
        <h1><MachineName name={currentLatest.name} flag={currentLatest.flag} /></h1>
        <StatusLabel status={currentLatest.state} />
        {#if data.canManage}
          <form method="POST" action="?/delete">
            <ConfirmAction
              compact
              label="Delete machine"
              title={`Delete ${data.machine.name}?`}
              description="Monitoring will stop. You can restore this machine during the recovery window."
            />
          </form>
        {/if}
      </div>
      <div class="machine-meta">
        <span class:platform={data.agent !== null}>
          {data.agent ? `${data.agent.platform} ${data.agent.arch}` : "Agent not enrolled"}
        </span>
        <span>Last report {formatRelativeTime(currentLatest.observedAt)}</span>
        <MachineLive
          active={activeTab === "overview" && data.agent !== null}
          ticketEndpoint={`/${data.workspace.slug}/machines/${data.machine.id}/live-ticket`}
          fallbackEndpoint={`/${data.workspace.slug}/machines/${data.machine.id}/latest`}
          initialObservedAt={data.latest.observedAt}
          onSnapshot={applyLiveSnapshot}
          onFallback={applyDurableFallback}
        />
      </div>
    </header>

    {#if deleteError}<p class="page-error" role="alert">{deleteError}</p>{/if}

    <div class="machine-tabs">
      <Tabs.Root bind:value={activeTab}>
        <Tabs.List class="tabs" aria-label="Machine details">
          {#each tabs as tab}
            <Tabs.Trigger class="tab" value={tab.id}>{tab.label}</Tabs.Trigger>
          {/each}
        </Tabs.List>

        <Tabs.Content class="panel" value="overview">
          {#if data.billing}
            <div class="billing">
              <BillingSummary billing={data.billing} />
              <button type="button" onclick={() => (activeTab = "billing")}>
                View billing and traffic
              </button>
            </div>
          {/if}
          <MachineOverview detail={data} latest={currentLatest} />
        </Tabs.Content>
        <Tabs.Content class="panel" value="probes">
          <MachineProbes tasks={data.probeTasks} />
        </Tabs.Content>
        {#if data.machine.containersEnabled}
          <Tabs.Content class="panel" value="containers">
            <MachineContainers inventory={data.containerInventory} />
          </Tabs.Content>
        {/if}
        <Tabs.Content class="panel" value="events">
          <MachineEvents events={data.events} />
        </Tabs.Content>
        {#if data.canManage}
          <Tabs.Content class="panel" value="billing">
            <MachineBilling detail={data} active={activeTab === "billing"} result={form ?? null} />
          </Tabs.Content>
          <Tabs.Content class="panel" value="config">
            <MachineConfig machine={data.machine} result={form ?? null} />
            {#if data.canAdministerAgent}
              <MachineEnrollment
                tokens={data.enrollmentTokens}
                result={form ?? null}
                ingestOrigin={data.ingestOrigin}
                installOrigin={data.installOrigin}
                checksums={data.installerChecksums}
                manageHref={`/${data.workspace.slug}/machines/${data.machine.id}?tab=config`}
              />
            {/if}
            {#if data.agent}
              <AgentUpdateControls
                agent={data.agent}
                commands={data.agentCommands}
                result={form}
                canInstall={data.canAdministerAgent}
              />
            {/if}
          </Tabs.Content>
        {/if}
      </Tabs.Root>
    </div>
  </main>
{/key}

<style>
  .billing {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--space-2);
    padding-bottom: var(--space-3);
  }
  .billing button {
    background: none;
    color: var(--accent);
    border: none;
    cursor: pointer;
    font: inherit;
    font-size: var(--text-sm);
    padding: 0;
    min-height: var(--control-size);
  }
  .billing button:hover {
    text-decoration: underline;
  }
  main {
    width: min(100% - 48px, var(--content-wide));
    margin: 0 auto;
    padding: var(--space-6) 0 var(--space-8);
  }

  .page-header {
    padding-bottom: var(--space-4);
    border-bottom: 1px solid var(--border);
  }

  .page-header > a {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-xs);
    text-decoration: none;
  }

  .page-header > a:hover {
    color: var(--text);
  }

  .title-row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-top: var(--space-3);
  }

  .title-row form {
    margin-left: auto;
  }

  h1,
  p {
    margin: 0;
  }

  h1 {
    min-width: 0;
    overflow: hidden;
    font-size: var(--text-xl);
    font-weight: 600;
    line-height: var(--leading-xl);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .machine-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-4);
    margin-top: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  .machine-meta > span {
    font-family: var(--font-mono);
  }

  .page-error {
    margin: var(--space-3) 0 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-control);
    color: var(--status-down);
    background: var(--status-down-bg);
    font-size: var(--text-sm);
  }

  .machine-tabs :global(.tabs) {
    display: flex;
    height: 38px;
    overflow-x: auto;
    gap: var(--space-1);
    border-bottom: 1px solid var(--border);
  }

  .machine-tabs :global(.tab) {
    height: 100%;
    flex: none;
    padding: 0 var(--space-3);
    border: 0;
    border-radius: var(--radius-button) var(--radius-button) 0 0;
    color: var(--text-muted);
    background: transparent;
    font: inherit;
    font-size: var(--text-base);
    cursor: pointer;
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .machine-tabs :global(.tab:hover) {
    color: var(--text);
  }

  .machine-tabs :global(.tab:focus-visible) {
    outline-offset: -2px;
  }

  .machine-tabs :global(.tab:hover:not([data-state="active"])) {
    background: var(--surface-subtle);
  }

  .machine-tabs :global(.tab[data-state="active"]) {
    color: var(--text);
    box-shadow: inset 0 -2px 0 var(--accent);
    font-weight: 600;
  }

  .machine-tabs :global(.panel) {
    padding-top: var(--space-5);
  }

  @container (max-width: 768px) {
    main {
      width: min(100% - 32px, var(--content-wide));
    }
  }

  @container (max-width: 520px) {
    main {
      width: min(100% - 24px, var(--content-wide));
      padding-top: var(--space-4);
    }

    .machine-tabs :global(.tabs) {
      gap: 0;
    }

    .machine-tabs :global(.tab) {
      padding-inline: var(--space-2);
    }

    .title-row {
      gap: var(--space-2);
    }

    .machine-tabs :global(.panel) {
      padding-top: var(--space-2);
    }
  }

  @container (max-width: 380px) {
    .machine-tabs :global(.tabs:has(.tab:nth-child(5))) {
      height: auto;
      flex-wrap: wrap;
    }
    .machine-tabs :global(.tabs:has(.tab:nth-child(5)) .tab) {
      flex: 1 0 30%;
      height: 44px;
    }
    .machine-meta .platform {
      display: none;
    }

    .machine-tabs :global(.tab) {
      padding-inline: var(--space-1);
      font-size: var(--text-sm);
    }
  }
</style>
