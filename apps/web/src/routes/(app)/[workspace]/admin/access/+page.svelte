<script lang="ts">
  import { page } from "$app/state";
  import Heading from "#lib/components/admin/page-heading.svelte";
  import SectionLinks from "#lib/components/admin/section-links.svelte";
  import AccessMemberTable from "#lib/components/admin/access-member-table.svelte";
  import ResourceAccessTable from "#lib/components/admin/resource-access-table.svelte";

  let { data, form } = $props();
  const grants = $derived(
    form?.kind === "grant" ||
      page.url.searchParams.get("view") === "permissions" ||
      page.url.searchParams.has("member") ||
      page.url.searchParams.has("resourcePage"),
  );
  const invitationUrl = $derived(form?.kind === "invite" ? (form.invitationUrl ?? null) : null);
  const invitationExpiresAt = $derived(
    form?.kind === "invite" ? (form.invitationExpiresAt ?? null) : null,
  );
</script>

<svelte:head><title>Access · AlphaPing</title></svelte:head>

<main class="access-page">
  <Heading
    title="Members & access"
    description="Invite people, manage workspace roles and grant access to individual resources."
  />
  <SectionLinks
    label="Access settings"
    links={[
      { href: page.url.pathname, name: "Members", active: !grants },
      { href: "?view=permissions", name: "Resource access", active: grants },
    ]}
  />
  {#if form?.message}<p class="notice" role="alert">{form.message}</p>
  {:else if form?.kind === "revoke" && form.updated}<p class="notice" role="status">
      Invitation revoked.
    </p>{/if}
  {#if !grants}
    <AccessMemberTable
      members={data.access.members}
      invitations={data.access.invitations}
      memberPagination={data.access.memberPagination}
      invitationPagination={data.access.invitationPagination}
      {invitationUrl}
      {invitationExpiresAt}
    />
  {:else}
    {#key data.access.selectedMemberId}
      <ResourceAccessTable
        members={data.access.members}
        selectableMembers={data.access.selectableMembers}
        selectedMemberId={data.access.selectedMemberId}
        resources={data.access.resources}
        pagination={data.access.resourcePagination}
      />
    {/key}{/if}
</main>
