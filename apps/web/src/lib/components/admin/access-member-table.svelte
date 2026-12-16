<script lang="ts">
  import SelectField from "#lib/components/ui/select/select.svelte";
  import "./access.css";
  import InlineForm from "./inline-form.svelte";
  import { page } from "$app/state";
  import { ChevronLeft, ChevronRight, Copy, RotateCcw, UserPlus } from "@lucide/svelte";
  import { SvelteURLSearchParams } from "svelte/reactivity";

  import type {
    WorkspaceAccessInvitation,
    WorkspaceAccessMember,
    WorkspaceAccessPagination,
  } from "#lib/server/workspace-access.ts";
  import Button from "#lib/components/ui/button/button.svelte";

  let {
    members,
    invitations,
    memberPagination,
    invitationPagination,
    invitationUrl,
    invitationExpiresAt,
  }: {
    members: readonly WorkspaceAccessMember[];
    invitations: readonly WorkspaceAccessInvitation[];
    memberPagination: WorkspaceAccessPagination;
    invitationPagination: WorkspaceAccessPagination;
    invitationUrl: string | null;
    invitationExpiresAt: number | null;
  } = $props();
  import { saveForm } from "#lib/components/ui/save-form.ts";
  let copied = $state(false);
  let copyError = $state(false);

  function paginationHref(name: "memberPage" | "invitationPage", value: number): string {
    const params = new SvelteURLSearchParams(page.url.searchParams.toString());
    if (value <= 1) params.delete(name);
    else params.set(name, String(value));
    if (name === "memberPage") params.delete("member");
    const query = params.toString();
    return `${page.url.pathname}${query ? `?${query}` : ""}`;
  }

  async function copyInvitation(): Promise<void> {
    if (!invitationUrl) return;
    copyError = false;
    try {
      await navigator.clipboard.writeText(invitationUrl);
      copied = true;
      setTimeout(() => (copied = false), 1_500);
    } catch {
      copyError = true;
    }
  }
</script>

<section class="panel records" aria-labelledby="members-title">
  <header class="panel-heading">
    <div>
      <h2 id="members-title">Members</h2>
      <p>
        {memberPagination.total}{memberPagination.totalCapped ? "+" : ""} workspace accounts
      </p>
    </div>
  </header>

  <form class="invite-form" method="POST" action="?/invite" use:saveForm={true}>
    <label>
      <span>Email</span><input
        type="email"
        name="email"
        placeholder="colleague@example.com"
        required
        maxlength="254"
        autocomplete="off"
      />
    </label>
    <label>
      <span>Role</span><SelectField
        name="role"
        label="Role"
        value="member"
        options={[
          { value: "member", label: "Member" },
          { value: "admin", label: "Administrator" },
        ]}
      />
    </label>
    <Button type="submit"><UserPlus size={14} />Create invitation</Button>
  </form>

  <p class="invite-help">Share the invitation link directly with the recipient.</p>
  {#if invitationUrl}
    <div class="invite-result" role="status">
      <div>
        <strong>Invitation ready</strong><span>
          Expires {new Date(invitationExpiresAt ?? 0).toLocaleString()}
        </span>
      </div>
      <input
        class="invitation-link"
        aria-label="Invitation link"
        readonly
        value={invitationUrl}
        onclick={(event) => event.currentTarget.select()}
      />
      <Button variant="secondary" onclick={copyInvitation}>
        <Copy size={14} />{copied ? "Copied" : "Copy"}
      </Button>
      {#if copyError}<p class="copy-error" role="status">
          Copy is unavailable. Select the invitation link to copy it manually.
        </p>{/if}
    </div>
  {/if}

  <div class="table-wrap">
    <table>
      <thead><tr><th>Account</th><th>Membership</th></tr></thead>
      <tbody>
        {#each members as member (member.id)}
          <tr>
            <td>
              <strong>{member.name}</strong><span>
                {member.email}{member.current ? " · you" : ""}
              </span>
              {#if member.role === "member" && member.status === "active"}<a
                  href={`?view=permissions&member=${encodeURIComponent(member.id)}`}
                >
                  Edit resource access
                </a>{/if}
            </td>
            <td>
              {#if member.current}Administrator · Active{:else}
                <InlineForm action="?/membership" name={`Save ${member.name}`}>
                  <input type="hidden" name="memberId" value={member.id} />
                  <label>
                    <span>Role</span>
                    <SelectField
                      name="role"
                      label={`Role for ${member.name}`}
                      value={member.role}
                      options={[
                        { value: "admin", label: "Administrator" },
                        { value: "member", label: "Member" },
                      ]}
                    />
                  </label>
                  <label>
                    <span>Status</span>
                    <SelectField
                      name="status"
                      label={`Status for ${member.name}`}
                      value={member.status}
                      options={[
                        { value: "active", label: "Active" },
                        { value: "suspended", label: "Suspended" },
                      ]}
                    />
                  </label>
                </InlineForm>{/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  {#if memberPagination.pages > 1}
    <nav class="pagination" aria-label="Workspace member pages">
      {#if memberPagination.page > 1}
        <a href={paginationHref("memberPage", memberPagination.page - 1)}>
          <ChevronLeft size={13} />Previous
        </a>
      {:else}<span><ChevronLeft size={13} />Previous</span>{/if}
      <strong>Page {memberPagination.page} of {memberPagination.pages}</strong>
      {#if memberPagination.page < memberPagination.pages}
        <a href={paginationHref("memberPage", memberPagination.page + 1)}>
          Next<ChevronRight size={13} />
        </a>
      {:else}<span>Next<ChevronRight size={13} /></span>{/if}
    </nav>
  {/if}

  {#if invitationPagination.total > 0}
    <div class="pending">
      <h3>
        Pending invitations · {invitationPagination.total}{invitationPagination.totalCapped
          ? "+"
          : ""}
      </h3>
      {#each invitations as invitation (invitation.id)}
        <div class="pending__row">
          <div>
            <strong>{invitation.email}</strong><span>
              {invitation.role} · {invitation.expired
                ? "expired"
                : `expires ${new Date(invitation.expiresAt).toLocaleDateString()}`}
            </span>
          </div>
          <form method="POST" action="?/revokeInvite">
            <input type="hidden" name="invitationId" value={invitation.id} />
            <button
              class="revoke"
              title="Revoke invitation"
              aria-label={`Revoke invitation for ${invitation.email}`}
            >
              <RotateCcw size={14} /> Revoke
            </button>
          </form>
        </div>
      {/each}
      {#if invitationPagination.pages > 1}
        <nav class="pagination" aria-label="Pending invitation pages">
          {#if invitationPagination.page > 1}
            <a href={paginationHref("invitationPage", invitationPagination.page - 1)}>
              <ChevronLeft size={13} />Previous
            </a>
          {:else}<span><ChevronLeft size={13} />Previous</span>{/if}
          <strong>Page {invitationPagination.page} of {invitationPagination.pages}</strong>
          {#if invitationPagination.page < invitationPagination.pages}
            <a href={paginationHref("invitationPage", invitationPagination.page + 1)}>
              Next<ChevronRight size={13} />
            </a>
          {:else}<span>Next<ChevronRight size={13} /></span>{/if}
        </nav>
      {/if}
    </div>
  {/if}
</section>

<style>
  .invite-form,
  .invite-result {
    display: grid;
    align-items: end;
    grid-template-columns: minmax(0, 1fr) 170px auto;
    gap: 12px;
  }
  .invite-help,
  .invite-result span,
  .pending span {
    display: block;
    font-size: 13px;
    color: var(--text-muted);
    margin: 8px 0 20px;
  }
  .invite-result {
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    margin-bottom: 20px;
    background: var(--accent-soft);
    border-radius: var(--radius-control);
    padding: 14px;
  }
  .invite-result span,
  .pending span {
    margin: 3px 0;
  }
  .copy-error {
    grid-column: 1/-1;
    color: var(--status-down);
  }
  .pending {
    margin-top: 24px;
  }
  h3 {
    font-size: 15px;
  }
  .pending__row,
  .revoke {
    display: flex;
    align-items: center;
    gap: 10px;
    justify-content: space-between;
    overflow-wrap: anywhere;
    flex-wrap: wrap;
  }
  .pending__row {
    border-top: 1px solid var(--border);
    padding: 10px 0;
  }
  .revoke {
    color: var(--status-down);
    border: none;
    background: transparent;
    cursor: pointer;
  }
  @container (max-width:690px) {
    .invite-form,
    .invite-result {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
