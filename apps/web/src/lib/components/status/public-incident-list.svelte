<script lang="ts">
  import { Activity, Check, Crosshair, Search } from "@lucide/svelte";
  import type { PublicStatusPage } from "@alphaping/db";

  let {
    incidents,
    resolved = false,
  }: { incidents: PublicStatusPage["incidents"]; resolved?: boolean } = $props();
</script>

{#if incidents.length > 0}
  <section class:resolved aria-labelledby={resolved ? "resolved-title" : "incidents-title"}>
    <h2 id={resolved ? "resolved-title" : "incidents-title"}>
      {resolved ? "Recently resolved" : "Active incidents"}
    </h2>
    <div class="records">
      {#each incidents as incident (incident.id)}
        <article class="incident">
          <div class="incident-title">
            <div>
              <strong>{incident.title}</strong><span>{incident.severity} · {incident.state}</span>
            </div>
            <time>
              {incident.resolvedAt === null ? "Started" : "Resolved"}
              {new Date(incident.resolvedAt ?? incident.startsAt).toLocaleString()}
            </time>
          </div>
          {#if incident.summary}<p>{incident.summary}</p>{/if}
          {#if incident.affectedServices.length}
            <div class="affected">
              {#each incident.affectedServices as service}<span>
                  {service.name} · {service.impact}
                </span>{/each}
            </div>
          {/if}
          {#if incident.updates.length}
            <details>
              <summary>
                {incident.updates.length}
                {incident.updates.length === 1 ? "update" : "updates"}
              </summary>
              <ol>
                {#each incident.updates as update (update.id)}
                  <li>
                    <span class={`node node--${update.state}`} aria-hidden="true">
                      {#if update.state === "resolved"}<Check size={12} strokeWidth={2.2} />
                      {:else if update.state === "monitoring"}<Activity size={12} />
                      {:else if update.state === "identified"}<Crosshair size={12} />
                      {:else}<Search size={12} />{/if}
                    </span>
                    <div>
                      <strong>{update.state}</strong>
                      <p>{update.body}</p>
                      <time>{new Date(update.publishedAt).toLocaleString()}</time>
                    </div>
                  </li>
                {/each}
              </ol>
            </details>
          {/if}
        </article>
      {/each}
    </div>
  </section>
{/if}

<style>
  section {
    margin-top: var(--space-8);
  }

  h2 {
    margin: 0 0 16px;
    font-size: 22px;
    font-weight: 600;
    scroll-margin-top: 24px;
  }
  .records {
    padding: 0 20px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-panel);
    box-shadow: var(--shadow-card);
    overflow-wrap: anywhere;
  }
  .incident {
    padding: 20px 0;
  }
  .incident + .incident {
    border-top: 1px solid var(--border);
  }
  summary {
    width: fit-content;
    margin: 8px 0 -6px;
    padding-block: 8px;
    font-size: var(--text-sm);
    cursor: pointer;
    color: var(--accent);
  }
  .incident-title {
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .incident-title strong,
  .incident-title span {
    display: block;
  }

  .incident-title strong {
    font-size: 16px;
    font-weight: 600;
  }

  .incident-title span,
  .incident time {
    margin-top: var(--space-1);
    color: var(--text-faint);
    font-size: var(--text-xs);
    text-transform: capitalize;
  }

  section:not(.resolved) .incident-title span {
    color: var(--status-degraded);
    font-weight: 550;
  }

  .incident-title > time {
    flex: none;
    margin-top: 0;
    text-transform: none;
  }

  .incident > p {
    margin: var(--space-2) 0 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
    line-height: var(--leading-sm);
  }

  .affected {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    margin-top: var(--space-2);
  }

  .affected span {
    padding: 2px var(--space-2);
    border-radius: var(--radius-pill);
    color: var(--text-muted);
    background: var(--surface-subtle);
    font-size: var(--text-xs);
  }

  ol {
    margin: var(--space-4) 0 0;
    padding: 0;
    list-style: none;
  }

  li {
    position: relative;
    display: grid;
    grid-template-columns: 22px minmax(0, 1fr);
    gap: var(--space-2);
    padding-bottom: var(--space-4);
  }

  li:last-child {
    padding-bottom: 0;
  }

  /* Thin vertical rail connecting the update nodes */
  li::before {
    position: absolute;
    top: 22px;
    bottom: 0;
    left: 10px;
    width: 1px;
    background: var(--border);
    content: "";
  }

  li:last-child::before {
    display: none;
  }

  .node {
    z-index: 1;
    display: grid;
    width: 22px;
    height: 22px;
    place-items: center;
    border-radius: var(--radius-pill);
    color: var(--text-muted);
    background: var(--surface-subtle);
  }

  .node--resolved {
    color: var(--status-healthy);
    background: var(--status-healthy-bg);
  }

  .node--monitoring {
    color: var(--accent);
    background: var(--surface-subtle);
  }

  .node--identified,
  .node--investigating {
    color: var(--status-degraded);
    background: var(--status-degraded-bg);
  }

  li strong {
    font-size: var(--text-xs);
    font-weight: 600;
    text-transform: capitalize;
  }

  li p {
    margin: var(--space-1) 0;
    color: var(--text-muted);
    font-size: var(--text-xs);
    line-height: var(--leading-xs);
    white-space: pre-wrap;
  }

  li time {
    font-size: var(--text-xs);
  }

  @media (max-width: 560px) {
    .incident-title {
      flex-direction: column;
      gap: var(--space-1);
    }
  }
</style>
