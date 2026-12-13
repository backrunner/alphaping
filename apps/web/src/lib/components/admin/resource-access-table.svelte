<script lang="ts">
  import "./access.css";
  import ResourceSearch from "./resource-search.svelte";
  import InlineForm from "./inline-form.svelte";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { ChevronLeft, ChevronRight, ShieldCheck } from "@lucide/svelte";
  import { SvelteURLSearchParams } from "svelte/reactivity";

  import type {
    WorkspaceAccessMember,
    WorkspaceAccessPagination,
    WorkspaceAccessResource,
  } from "#lib/server/workspace-access.ts";

  let {
    members,
    selectableMembers,
    selectedMemberId,
    resources,
    pagination,
  }: {
    members: readonly WorkspaceAccessMember[];
    selectableMembers?: readonly WorkspaceAccessMember[];
    selectedMemberId: string | null;
    resources: readonly WorkspaceAccessResource[];
    pagination: WorkspaceAccessPagination;
  } = $props();
  const selectable = $derived(
    selectableMembers ??
      members.filter((member) => member.role === "member" && member.status === "active"),
  );

  const currentMember = $derived(selectable.find((member) => member.id === selectedMemberId));
  function memberHref(memberId: string): string {
    const params = new SvelteURLSearchParams(page.url.searchParams.toString());
    params.set("member", memberId);
    params.delete("resourcePage");
    const query = params.toString();
    return `${page.url.pathname}${query ? `?${query}` : ""}`;
  }

  function paginationHref(value: number): string {
    const params = new SvelteURLSearchParams(page.url.searchParams.toString());
    if (value <= 1) params.delete("resourcePage");
    else params.set("resourcePage", String(value));
    const query = params.toString();
    return `${page.url.pathname}${query ? `?${query}` : ""}`;
  }
</script>

<section class="panel records" aria-labelledby="resource-access-title">
  <header class="panel-heading">
    <div>
      <h2 id="resource-access-title">Resource access</h2>
      <p>Manage includes viewing. An explicit denial overrides inherited access.</p>
    </div>
    {#if selectable.length > 0}
      <label>
        <span>Member</span><select
          onchange={(event) => void goto(memberHref(event.currentTarget.value), { reset: false })}
        >
          {#each selectable as member (member.id)}<option
              value={member.id}
              selected={member.id === selectedMemberId}
            >
              {member.name} · {member.email}
            </option>{/each}
        </select>
        <small>{currentMember?.email}</small>
      </label>
    {/if}
  </header>

  {#if selectedMemberId}<ResourceSearch member={selectedMemberId} />{/if}
  {#if !selectedMemberId}
    <div class="empty">
      <ShieldCheck size={18} /><strong>No member accounts</strong><span>
        Invite a member before assigning resource access.
      </span>
    </div>
  {:else if resources.length === 0}
    <div class="empty">
      <ShieldCheck size={18} /><strong>No resources</strong><span>
        {page.url.searchParams.has("q")
          ? "Try another resource name or clear the search."
          : "Add a machine or service first."}
      </span>
    </div>
  {:else}
    <div>
      <table>
        <thead><tr><th>Resource</th><th>Permission</th></tr></thead>
        <tbody>
          {#each resources as resource (`${selectedMemberId}:${resource.type}:${resource.id}`)}
            <tr>
              <td><strong>{resource.name}</strong><span>{resource.type}</span></td>
              <td>
                <InlineForm action="?/grant" name={`Save access for ${resource.name}`}>
                  <input type="hidden" name="memberId" value={selectedMemberId} />
                  <input type="hidden" name="resourceType" value={resource.type} />
                  <input type="hidden" name="resourceId" value={resource.id} />
                  <label class="permission">
                    <select name="permission" aria-label={`Permission for ${resource.name}`}>
                      <option value="none" selected={resource.permission === "none"}>
                        {resource.type === "container" ? "Inherit from machine" : "No access"}
                      </option>
                      <option value="view" selected={resource.permission === "view"}>View</option>
                      <option value="manage" selected={resource.permission === "manage"}>
                        Manage
                      </option>
                      <option value="deny" selected={resource.permission === "deny"}>
                        Explicit deny
                      </option>
                    </select>
                  </label>
                </InlineForm>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    {#if pagination.pages > 1}
      <nav class="pagination" aria-label="Workspace resource pages">
        {#if pagination.page > 1}
          <a href={paginationHref(pagination.page - 1)}><ChevronLeft size={13} />Previous</a>
        {:else}<span><ChevronLeft size={13} />Previous</span>{/if}
        <strong>
          Page {pagination.page} of {pagination.pages} · {pagination.total}{pagination.totalCapped
            ? "+"
            : ""} resources
        </strong>
        {#if pagination.page < pagination.pages}
          <a href={paginationHref(pagination.page + 1)}>Next<ChevronRight size={13} /></a>
        {:else}<span>Next<ChevronRight size={13} /></span>{/if}
      </nav>
    {/if}
  {/if}
</section>

<style>
  header label {
    width: min(340px, 100%);
  }
  small {
    display: none;
  }
  @container (max-width:720px) {
    small {
      display: block;
      overflow-wrap: anywhere;
      font-size: 13px;
      font-weight: 400;
    }
  }
  @container (min-width:721px) {
    .permission {
      min-width: min(190px, 100%);
    }
  }
</style>
