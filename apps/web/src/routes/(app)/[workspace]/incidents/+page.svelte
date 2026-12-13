<script lang="ts">
  import { page } from "$app/state";
  import { Bell, Megaphone, Plus } from "@lucide/svelte";

  import AnnouncementCreateForm from "#lib/components/incidents/announcement-create-form.svelte";
  import IncidentCreateForm from "#lib/components/incidents/incident-create-form.svelte";
  import IncidentItem from "#lib/components/incidents/incident-item.svelte";
  import Button from "#lib/components/ui/button/button.svelte";
  import EmptyState from "#lib/components/ui/empty-state/empty-state.svelte";
  import { formatLocalDateTimeInput } from "#lib/utils/format.ts";

  let { data, form } = $props();
  let incidentFormOpen = $state<boolean | null>(null);
  let announcementFormOpen = $state<boolean | null>(null);
  const incidentFormError = $derived(form?.kind === "incident" && "message" in form);
  const announcementFormError = $derived(form?.kind === "announcement" && "message" in form);
  const showCreateIncident = $derived(incidentFormOpen ?? incidentFormError);
  const showCreateAnnouncement = $derived(announcementFormOpen ?? announcementFormError);
  const activeOnly = $derived(page.url.searchParams.get("state") === "active");
  const visibleIncidents = $derived(
    activeOnly
      ? data.incidents.filter((incident) => incident.state !== "resolved")
      : data.incidents,
  );

  const nowTimestamp = Date.now();
  const timezoneOffsetMinutes = new Date(nowTimestamp).getTimezoneOffset();
  const localNow = formatLocalDateTimeInput(nowTimestamp);
  const localTomorrow = formatLocalDateTimeInput(nowTimestamp + 24 * 60 * 60_000);
  const incidentErrorProps = $derived(
    form?.kind === "incident" && "message" in form ? { error: form.message } : {},
  );
  const announcementErrorProps = $derived(
    form?.kind === "announcement" && "message" in form ? { error: form.message } : {},
  );
  const updateError = $derived(form?.kind === "update" && "message" in form ? form.message : null);

  function toggleIncidentForm(): void {
    incidentFormOpen = !showCreateIncident;
    if (incidentFormOpen) announcementFormOpen = false;
  }

  function toggleAnnouncementForm(): void {
    announcementFormOpen = !showCreateAnnouncement;
    if (announcementFormOpen) incidentFormOpen = false;
  }
</script>

<svelte:head><title>Incidents · {data.workspace.name}</title></svelte:head>

<main>
  <header class="page-header">
    <div>
      <h1>Incidents</h1>
      <p>Operational updates and time-bound announcements</p>
    </div>
    <div class="actions">
      {#if data.canManageAnnouncements}<Button
          variant="secondary"
          aria-controls="create-announcement-panel"
          aria-expanded={showCreateAnnouncement}
          onclick={toggleAnnouncementForm}
        >
          <Megaphone size={14} />Announcement
        </Button>{/if}
      {#if data.canCreateIncident}<Button
          aria-controls="create-incident-panel"
          aria-expanded={showCreateIncident}
          onclick={toggleIncidentForm}
        >
          <Plus size={14} />New incident
        </Button>{/if}
    </div>
  </header>

  {#if form && "created" in form && form.created && !showCreateIncident && !showCreateAnnouncement}
    <p class="success" role="status" data-action-result>
      {form.kind === "incident" ? "Incident created." : "Announcement published."}
    </p>
  {/if}
  {#if showCreateIncident}
    <IncidentCreateForm
      services={data.services}
      {localNow}
      {timezoneOffsetMinutes}
      {...incidentErrorProps}
      oncancel={() => (incidentFormOpen = false)}
    />
  {/if}

  {#if showCreateAnnouncement && data.canManageAnnouncements}
    <AnnouncementCreateForm
      {localNow}
      {localTomorrow}
      {timezoneOffsetMinutes}
      {...announcementErrorProps}
      oncancel={() => (announcementFormOpen = false)}
    />
  {/if}

  {#if data.announcements.length > 0}
    <section class="announcements">
      <header>
        <div>
          <h2>Visible announcements</h2>
          <span>{data.announcements.length} active or scheduled</span>
        </div>
      </header>
      {#each data.announcements as announcement (announcement.id)}
        <article>
          <div>
            <strong>{announcement.title}</strong><span>
              {announcement.visibility} · {announcement.severity}
            </span>
          </div>
          <p>{announcement.body}</p>
          <small>
            {new Date(announcement.startsAt).toLocaleString()} → {new Date(
              announcement.expiresAt,
            ).toLocaleString()}
          </small>
        </article>
      {/each}
    </section>
  {/if}

  <section class="incidents">
    <header>
      <div>
        <h2>Incident timeline</h2>
        <span>{activeOnly ? "Active incidents" : "Newest incidents first"}</span>
      </div>
      <nav aria-label="Filter incidents">
        <a
          aria-current={!activeOnly ? "page" : undefined}
          class:active={!activeOnly}
          href={`/${data.workspace.slug}/incidents`}
        >
          All
        </a>
        <a
          aria-current={activeOnly ? "page" : undefined}
          class:active={activeOnly}
          href={`/${data.workspace.slug}/incidents?state=active`}
        >
          Active
        </a>
      </nav>
    </header>
    {#if updateError}<p class="form-error" role="alert">{updateError}</p>{/if}
    {#if visibleIncidents.length > 0}
      {#each visibleIncidents as incident (incident.id)}<IncidentItem {incident} />{/each}
    {:else}
      <EmptyState
        icon={Bell}
        title="No incidents recorded"
        description="Service interruptions and progress updates will appear here."
        compact
      />
    {/if}
  </section>
</main>

<style>
  .success {
    color: var(--status-healthy);
    margin-top: 16px;
    font-size: 14px;
  }
  main {
    width: min(100% - 48px, var(--content-wide));
    margin: 0 auto;
    padding: var(--space-6) 0 var(--space-8);
  }
  .page-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    padding-bottom: var(--space-4);
    border-bottom: 1px solid var(--border);
  }

  h1,
  h2,
  p {
    margin: 0;
  }
  h1 {
    font-size: var(--text-xl);
    font-weight: 600;
    line-height: var(--leading-xl);
  }
  .page-header p {
    margin-top: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
  .actions {
    flex-wrap: wrap;
    display: flex;
    gap: var(--space-2);
  }
  section {
    margin-top: 18px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-panel);
    padding: 18px 20px 4px;
    overflow-wrap: anywhere;
  }
  section > header {
    flex-wrap: wrap;
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
    margin-bottom: var(--space-3);
  }
  section > header > div {
    flex-wrap: wrap;
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
  }
  section h2 {
    font-size: 17px;
    font-weight: 600;
  }
  section header span {
    color: var(--text-faint);
    font-size: var(--text-xs);
  }
  section header nav {
    display: flex;
    gap: 2px;
    padding: 4px;
    border-radius: var(--radius-card);
    background: var(--surface-subtle);
  }
  section header nav a {
    display: inline-flex;
    height: var(--control-size);
    align-items: center;
    padding: 0 var(--space-3);
    border-radius: var(--radius-button);
    color: var(--text-muted);
    font-size: var(--text-xs);
    text-decoration: none;
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }
  section header nav a:hover {
    color: var(--text);
  }
  section header nav a.active {
    color: var(--text);
    background: var(--surface);
    box-shadow: 0 0 0 1px var(--border);
    font-weight: 620;
  }
  .announcements article {
    padding: var(--space-3) 0;
    border-top: 1px solid var(--border);
  }
  .announcements article > div {
    display: flex;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .announcements strong {
    font-size: var(--text-base);
    font-weight: 620;
  }
  .announcements span,
  .announcements small {
    color: var(--text-faint);
    font-size: var(--text-xs);
  }
  .announcements p {
    margin: var(--space-1) 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
    white-space: pre-wrap;
  }
  .form-error {
    margin: 0 0 var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-control);
    color: var(--status-down);
    background: var(--status-down-bg);
    font-size: var(--text-sm);
  }
  @container (max-width: 720px) {
    main {
      width: calc(100% - 28px);
    }
    section {
      padding: 14px 14px 2px;
    }
    .page-header {
      align-items: flex-start;
      flex-direction: column;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    section header nav a {
      transition: none;
    }
  }
</style>
