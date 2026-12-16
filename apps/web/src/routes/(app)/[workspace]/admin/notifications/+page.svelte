<script lang="ts">
  import { registerTools, snapshot } from "#lib/webmcp/registry.ts";
  import Disclosure from "#lib/components/ui/disclosure.svelte";
  import { page } from "$app/state";
  import ResourceSearch from "#lib/components/admin/resource-search.svelte";
  import ResourcePages from "#lib/components/ui/resource-pages.svelte";
  import { Mail, MessageCircle, Plus, RadioTower, Send, Webhook } from "@lucide/svelte";
  import Button from "#lib/components/ui/button/button.svelte";
  import ConfirmAction from "#lib/components/ui/confirm-action.svelte";
  import Heading from "#lib/components/admin/page-heading.svelte";
  import ChannelForm, { providerOptions } from "#lib/components/admin/channel-form.svelte";
  import RouteForm from "#lib/components/admin/route-form.svelte";
  import InlineForm from "#lib/components/admin/inline-form.svelte";
  import { saveForm } from "#lib/components/ui/save-form.ts";
  let { data, form } = $props();
  let adding = $state(false);
  const channels = $derived(data.notifications.channels);
  const active = $derived(channels.filter((channel) => channel.enabled));
  const rules = $derived(data.notifications.rules);
  const pagination = $derived(data.notifications.pagination);
  const query = $derived(page.url.searchParams.get("q")?.trim());
  const grouped = $derived(!!(pagination.previousCursor || pagination.nextCursor));
  let searchOpen = $derived(!!query);
  let ruleFilter = $state("");
  let shown = $state(30);
  const dimensions = {
    availability: "Availability",
    resource: "Resource threshold",
    recovery: "Recovery",
  };
  const matchingRules = $derived(
    rules.filter((rule) =>
      [rule.resourceName, rule.resourceType, rule.channelName, dimensions[rule.dimension]]
        .join(" ")
        .toLowerCase()
        .includes(ruleFilter.trim().toLowerCase()),
    ),
  );
  const providers = {
    resend: Mail,
    smtp: Mail,
    discord: MessageCircle,
    telegram: Send,
    slack: Webhook,
    bark: RadioTower,
    alphapush: Send,
  };
  const labels: Record<string, string> = {
    senderDomain: "Sender",
    recipientCount: "Recipients",
    relayHost: "Relay",
    webhookHost: "Host",
    destination: "Destination",
    endpointHost: "Endpoint",
    group: "Group",
  };

  $effect(() =>
    registerTools([
      snapshot(
        "alphaping_notifications",
        "Read channel availability and routing counts in this resource group.",
        () => ({
          channels: channels.map(({ name, provider, enabled }) => ({ name, provider, enabled })),
          routes: rules.length,
          activeRoutes: rules.filter(
            (rule) => rule.enabled && active.some((channel) => channel.id === rule.channelId),
          ).length,
          moreGroups: !!pagination.nextCursor,
        }),
      ),
    ]),
  );
</script>

<svelte:head><title>Notifications · AlphaPing</title></svelte:head>
<main>
  <Heading
    title="Notifications"
    description="Choose where alerts go and which events trigger them."
  />
  <section class="panel" aria-labelledby="channels-title">
    <header class="panel-heading">
      <div>
        <h2 id="channels-title">{channels.length ? "Channels" : "Add your first channel"}</h2>
        <p>
          {channels.length
            ? `${active.length} active · ${channels.length - active.length} paused`
            : "Use email, chat or push notifications to reach your team."}
        </p>
      </div>
      {#if !adding && channels.length}<Button onclick={() => (adding = true)}>
          <Plus size={15} />Add channel
        </Button>{/if}
    </header>
    {#if form?.kind === "channel"}<p class="notice" role={form.message ? "alert" : "status"}>
        {form.message ?? "Channels updated."}
      </p>{/if}
    {#if adding || !channels.length}
      <ChannelForm
        existing={!!channels.length}
        oncancel={() => (adding = false)}
        oncreated={() => (adding = false)}
      />
    {/if}
    {#each channels as channel (channel.id)}
      {@const Icon = providers[channel.provider]}
      <article>
        <div class="identity">
          <Icon size={18} /><strong>{channel.name}</strong>
          <span class:active={channel.enabled}>{channel.enabled ? "Active" : "Paused"}</span>
        </div>
        <div class="summary">
          <span>{providerOptions.find((p) => p.value === channel.provider)?.label}</span>
          {#each Object.entries(channel.summary) as [key, value]}
            <span>{labels[key] ?? key} · {String(value)}</span>
          {/each}
        </div>
        <div class="channel-actions">
          <div class="edit-channel">
            <Disclosure variant="compact">
              {#snippet label()}Edit channel{/snippet}
              <InlineForm action="?/updateChannel" name={`Save ${channel.name}`}>
                <input type="hidden" name="channelId" value={channel.id} />
                <label>
                  Channel name<input name="name" value={channel.name} maxlength="80" required />
                </label>
                <label class="enabled">
                  <input type="checkbox" name="enabled" checked={channel.enabled} />Enabled
                </label>
              </InlineForm>
            </Disclosure>
          </div>
          <form method="POST" action="?/deleteChannel" use:saveForm>
            <input type="hidden" name="channelId" value={channel.id} />
            <ConfirmAction
              compact
              title={`Delete ${channel.name}?`}
              label="Delete channel"
              description="This removes the channel and all routes using it. Alerts will no longer be sent to this destination."
            />
          </form>
        </div>
      </article>
    {/each}
  </section>
  <section class="panel" aria-labelledby="routes-title">
    <header class="panel-heading">
      <div>
        <h2 id="routes-title">Alert routing</h2>
        <p>
          {!active.length
            ? "Add or enable a channel before routing alerts."
            : !data.notifications.resources.length
              ? query || grouped
                ? "No resources found. Clear the search or switch groups."
                : "Add a machine or service before routing alerts."
              : "Send an event from a specific machine or service to an active channel."}
        </p>
      </div>
    </header>
    {#if form?.kind === "rule"}<p class="notice" role={form.message ? "alert" : "status"}>
        {form.message ?? "Alert routes updated."}
      </p>{/if}
    {#if active.length}
      {#if grouped || query}
        <div class="all-resources">
          <Disclosure variant="compact" bind:open={searchOpen}>
            {#snippet label()}Search all resources{query ? ` · ${query}` : ""}{/snippet}
            <div class="editor"><ResourceSearch /></div>
          </Disclosure>
        </div>
        <ResourcePages
          {pagination}
          description={`Choose from ${data.notifications.resources.length} resources in this group.`}
        />
      {/if}
      {#if data.notifications.resources.length}
        {#key page.url.search}<RouteForm
            channels={active}
            resources={data.notifications.resources}
          />{/key}
      {/if}
    {/if}
    {#if rules.length > 30 || ruleFilter}
      <div class="editor existing">
        <label>
          Existing routes · {matchingRules.length} of {rules.length}
          <input
            type="search"
            placeholder="Filter by resource, channel or event"
            bind:value={ruleFilter}
            oninput={() => (shown = 30)}
          />
        </label>
      </div>
    {/if}
    {#each matchingRules.slice(0, shown) as rule (rule.id)}
      <div class="route-row">
        <div><strong>{rule.resourceName}</strong><small>{rule.resourceType}</small></div>
        <span>{dimensions[rule.dimension]}</span>
        <div>
          {rule.channelName}{#if !rule.enabled || !active.some((channel) => channel.id === rule.channelId)}<small>
              Paused
            </small>{/if}
        </div>
        <form method="POST" action="?/deleteRule" use:saveForm>
          <input type="hidden" name="ruleId" value={rule.id} />
          <ConfirmAction
            compact
            label="Delete route"
            title={`Delete route for ${rule.resourceName}?`}
            description={`${rule.channelName} will stop receiving ${dimensions[rule.dimension].toLowerCase()} alerts for this resource.`}
          />
        </form>
      </div>
    {/each}
    {#if matchingRules.length > shown}
      <div class="existing">
        <Button variant="secondary" onclick={() => (shown += 30)}>Show more routes</Button>
      </div>
    {/if}
  </section>
</main>

<style>
  .all-resources {
    margin-bottom: 12px;
  }
  .existing {
    margin-top: 16px;
  }

  article,
  .route-row {
    border-top: 1px solid var(--border);
    margin-top: 16px;
    padding-top: 16px;
    overflow-wrap: anywhere;
  }
  .identity,
  .summary,
  .channel-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
  }
  .identity strong {
    font-size: 15px;
  }
  .identity span {
    font-size: 12px;
    color: var(--text-muted);
    background: var(--surface-subtle);
    padding: 3px 8px;
    border-radius: var(--radius-pill);
  }
  .identity .active {
    background: var(--status-healthy-bg);
    color: var(--status-healthy);
  }
  .summary {
    font-size: 13px;
    color: var(--text-muted);
    margin: 6px 0 0 28px;
  }
  .summary span + span {
    padding-left: 10px;
    border-left: 1px solid var(--border);
  }
  .channel-actions {
    justify-content: space-between;
  }
  .edit-channel {
    flex: 1;
    min-width: 0;
  }
  label {
    display: grid;
    gap: 5px;
    font-size: 13px;
    min-width: 0;
    flex: 1;
  }
  label input:not([type="checkbox"]) {
    width: 100%;
    min-width: 0;
    height: var(--control-size);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-control);
    background: var(--surface);
    color: var(--text);
    padding: 0 10px;
  }
  .enabled {
    display: flex;
    align-items: center;
    min-height: var(--control-size);
    flex: none;
  }
  .route-row {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
    gap: 14px;
    align-items: center;
  }
  .route-row small {
    display: block;
    text-transform: capitalize;
    color: var(--text-muted);
  }
  .notice {
    margin-bottom: 14px;
  }
  .panel-heading:last-child {
    margin: 0;
  }
  @container (max-width:620px) {
    .route-row {
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 6px;
    }
    .route-row form {
      grid-column: 2;
      grid-row: 1/4;
    }
    .summary {
      margin-left: 0;
    }
    .channel-actions {
      align-items: flex-start;
    }
  }
</style>
