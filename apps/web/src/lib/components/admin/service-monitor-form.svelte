<script lang="ts">
  import { monitorDraft } from "#lib/webmcp/draft.ts";
  import { Globe2, RadioTower, Server, ShieldCheck } from "@lucide/svelte";

  import ServiceRequestFields from "#lib/components/admin/service-request-fields.svelte";
  import ServiceScheduleFields from "#lib/components/admin/service-schedule-fields.svelte";
  import ServiceTargetFields from "#lib/components/admin/service-target-fields.svelte";
  import Button from "#lib/components/ui/button/button.svelte";

  import { saveForm } from "#lib/components/ui/save-form.ts";
  let {
    active,
    agents,
    agentPagination,
    result,
  }: {
    active: boolean;
    agents: readonly { id: string; name: string }[];
    agentPagination: { page: number; hasPrevious: boolean; hasNext: boolean };
    result: { kind?: string; message?: string; created?: boolean; serviceId?: string } | null;
  } = $props();

  let kind = $state<"http" | "tcp" | "icmp">("http");
  let executor = $state<"cloudflare" | "agent">("cloudflare");

  let previousExecutor: typeof executor = "cloudflare";
  function selectKind(next: typeof kind) {
    if (kind === next) return;
    if (next === "icmp") {
      previousExecutor = executor;
      executor = "agent";
    } else if (kind === "icmp") executor = previousExecutor;
    kind = next;
  }
</script>

<form
  method="POST"
  action="?/service"
  class="editor"
  use:monitorDraft={active && kind === "http" && executor === "cloudflare" ? "service" : null}
  use:saveForm
>
  <h2>Service details</h2>
  <div class="segments" role="group" aria-label="Check type">
    <button type="button" aria-pressed={kind === "http"} onclick={() => selectKind("http")}>
      <Globe2 size={13} />HTTP
    </button>
    <button type="button" aria-pressed={kind === "tcp"} onclick={() => selectKind("tcp")}>
      <Server size={13} />TCP
    </button>
    <button type="button" aria-pressed={kind === "icmp"} onclick={() => selectKind("icmp")}>
      <RadioTower size={13} />ICMP
    </button>
  </div>
  <input type="hidden" name="kind" value={kind} />
  <div class="fields two">
    <label>
      <span>Name</span><input
        name="name"
        required
        minlength="2"
        maxlength="80"
        placeholder="Public API"
      />
    </label><label>
      <span>Description</span><input
        name="description"
        maxlength="500"
        placeholder="Production availability"
      />
    </label>
  </div>
  <ServiceTargetFields
    {kind}
    bind:executor
    {agents}
    pagination={agentPagination}
    agentAnchor="service-monitor"
  />
  <ServiceRequestFields {kind} {executor} />
  <ServiceScheduleFields {executor} />
  {#if result?.kind === "service" && result.message}<p role="alert" class="notice">
      {result.message}
    </p>{/if}
  <footer>
    <span class="hint">
      {kind.toUpperCase()} via {executor === "agent" ? "Agent" : "Cloudflare"}
    </span>
    <Button type="submit" disabled={executor === "agent" && agents.length === 0}>
      <ShieldCheck size={15} />Create service
    </Button>
  </footer>
</form>
