<script lang="ts">
  import SelectField from "#lib/components/ui/select/select.svelte";
  import "./access.css";
  import ResourceSearch from "./resource-search.svelte";
  import InlineForm from "./inline-form.svelte";
  import { page } from "$app/state";
  import { ChevronLeft, ChevronRight, ExternalLink, ShieldCheck } from "@lucide/svelte";
  import { SvelteURLSearchParams } from "svelte/reactivity";

  import type {
    DashboardVisibility,
    PublicResourceSetting,
  } from "#lib/server/workspace-settings.ts";

  let {
    workspace,
    visibility,
    resources,
    resourcePagination,
  }: {
    workspace: string;
    visibility: DashboardVisibility;
    resources: readonly PublicResourceSetting[];
    resourcePagination: {
      previousCursor: string | null;
      nextCursor: string | null;
    };
  } = $props();

  function resourcePageParams(): SvelteURLSearchParams {
    const params = new SvelteURLSearchParams(page.url.searchParams.toString());
    for (const key of [...params.keys()]) {
      if (key !== "resourceCursor" && key !== "resourceDirection" && key !== "q")
        params.delete(key);
    }
    return params;
  }

  function actionHref(action: string): string {
    const params = resourcePageParams();
    const query = params.toString();
    return `?/${action}${query ? `&${query}` : ""}`;
  }

  function paginationHref(cursor: string, direction: "after" | "before"): string {
    const params = resourcePageParams();
    params.set("resourceCursor", cursor);
    params.set("resourceDirection", direction);
    const query = params.toString();
    return `${page.url.pathname}?${query}`;
  }
</script>

<section class="panel records" aria-labelledby="visibility-title">
  <header class="panel-heading">
    <div>
      <h2 id="visibility-title">Dashboard visibility</h2>
      <p>Default workspace dashboard</p>
    </div>
    {#if visibility === "public"}<a href={`/status/${workspace}`} target="_blank" rel="noreferrer">
        Open status page <ExternalLink size={12} />
      </a>{/if}
  </header>
  <InlineForm action={actionHref("visibility")} label="Save visibility" primary>
    <div class="visibility-form" role="radiogroup" aria-labelledby="visibility-title">
      <label>
        <input
          type="radio"
          name="visibility"
          value="private"
          checked={visibility === "private"}
        /><span><strong>Private</strong><small>Workspace members only</small></span>
      </label>
      <label>
        <input
          type="radio"
          name="visibility"
          value="authenticated"
          checked={visibility === "authenticated"}
        /><span><strong>Authenticated</strong><small>Signed-in users with grants</small></span>
      </label>
      <label>
        <input
          type="radio"
          name="visibility"
          value="public"
          checked={visibility === "public"}
        /><span><strong>Public</strong><small>Explicitly allowed resources</small></span>
      </label>
    </div>
  </InlineForm>
</section>
<section class="panel records" aria-label="Public resources">
  <div class="panel-heading">
    <div>
      <h2>Public resources</h2>
      <p>
        {visibility === "public"
          ? "Only resources marked visible appear on the public page."
          : "Guest access is off. These settings take effect when the dashboard is public."}
      </p>
    </div>
    <span>
      {resources.filter((resource) => resource.effect === "allow").length} marked visible on this page
    </span>
  </div>
  <ResourceSearch />
  {#if resources.length === 0}
    <div class="empty" role="status">
      <ShieldCheck size={18} /><strong>No resources on this page</strong><span>
        {page.url.searchParams.has("q")
          ? "Try another resource name or clear the search."
          : "Add a machine or service to configure guest access."}
      </span>
    </div>
  {:else}
    <div>
      <table>
        <thead><tr><th>Resource</th><th>Public access</th></tr></thead>
        <tbody>
          {#each resources as resource (`${resource.type}:${resource.id}`)}
            <tr>
              <td><strong>{resource.name}</strong><span>{resource.type}</span></td>
              <td>
                <InlineForm
                  action={actionHref("publicResource")}
                  name={`Save public access for ${resource.name}`}
                >
                  <input type="hidden" name="resourceId" value={resource.id} />
                  <input type="hidden" name="resourceType" value={resource.type} />
                  <label>
                    <span>Guest access</span>
                    <SelectField
                      name="effect"
                      label={`Guest access for ${resource.name}`}
                      value={resource.effect}
                      options={[
                        { value: "deny", label: "Hidden" },
                        { value: "allow", label: "Visible" },
                      ]}
                    />
                  </label>
                  <label>
                    <span>Details</span>
                    <SelectField
                      name="projectionProfile"
                      label={`Projection for ${resource.name}`}
                      value={resource.projectionProfile}
                      options={[
                        { value: "summary", label: "Summary" },
                        { value: "detailed", label: "Detailed" },
                      ]}
                    />
                  </label>
                </InlineForm>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
  {#if resourcePagination.previousCursor || resourcePagination.nextCursor}
    <nav class="pagination" aria-label="Public resource pages">
      {#if resourcePagination.previousCursor}
        <a href={paginationHref(resourcePagination.previousCursor, "before")}>
          <ChevronLeft size={13} />Previous
        </a>
      {:else}<span><ChevronLeft size={13} />Previous</span>{/if}
      <strong>Showing {resources.length} resources</strong>
      {#if resourcePagination.nextCursor}
        <a href={paginationHref(resourcePagination.nextCursor, "after")}>
          Next<ChevronRight size={13} />
        </a>
      {:else}<span>Next<ChevronRight size={13} /></span>{/if}
    </nav>
  {/if}
</section>

<style>
  .visibility-form {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    margin-bottom: 16px;
  }
  .visibility-form label {
    display: flex;
    align-items: center;
    gap: 10px;
    cursor: pointer;
    padding: 14px;
    border: 1px solid var(--border);
    border-radius: var(--radius-control);
  }
  .visibility-form label:has(input:checked) {
    background: var(--accent-soft);
    border-color: var(--accent);
  }
  strong {
    font-size: 14px;
    color: var(--text);
    font-weight: 600;
  }
  small,
  .panel-heading > span {
    display: block;
    margin-top: 4px;
    line-height: 1.5;
    color: var(--text-muted);
    font-size: 13px;
    font-weight: 400;
  }
  header a {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--accent);
    font-size: 13px;
    text-decoration: none;
  }
  header a:hover {
    text-decoration: underline;
  }
  @container (max-width:760px) {
    .visibility-form {
      grid-template-columns: 1fr;
      gap: 8px;
    }
    .visibility-form label {
      padding: 10px;
    }
  }
</style>
