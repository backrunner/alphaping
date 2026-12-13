<script lang="ts">
  import { Globe2, Plus, RadioTower, Server, ShieldCheck } from "@lucide/svelte";

  import ServiceRequestFields from "#lib/components/admin/service-request-fields.svelte";
  import ServiceScheduleFields from "#lib/components/admin/service-schedule-fields.svelte";
  import ServiceTargetFields from "#lib/components/admin/service-target-fields.svelte";
  import Button from "#lib/components/ui/button/button.svelte";

  import { saveForm } from "#lib/components/ui/save-form.ts";
  let {
    agents,
    agentPagination,
    result,
  }: {
    agents: readonly { id: string; name: string }[];
    agentPagination: { page: number; hasPrevious: boolean; hasNext: boolean };
    result: { kind?: string; message?: string; created?: boolean } | null;
  } = $props();

  let editorOpen = $derived(result?.kind === "serviceCheck");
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

<section id="add-check" class="add-check">
  <details bind:open={editorOpen}>
    <summary><Plus size={14} />Add check</summary>
    <form method="POST" action="?/addCheck" class="editor" use:saveForm={true}>
      {#if result?.kind === "serviceCheck" && result.message}
        <p class="result result--error" role="alert">{result.message}</p>
      {:else if result?.kind === "serviceCheck" && result.created}
        <p class="result result--success" role="status">Check added.</p>
      {/if}

      <div role="group" class="segments" aria-label="Check type">
        <button
          type="button"
          class:active={kind === "http"}
          aria-pressed={kind === "http"}
          onclick={() => selectKind("http")}
        >
          <Globe2 size={13} />HTTP
        </button>
        <button
          type="button"
          class:active={kind === "tcp"}
          aria-pressed={kind === "tcp"}
          onclick={() => selectKind("tcp")}
        >
          <Server size={13} />TCP
        </button>
        <button
          type="button"
          class:active={kind === "icmp"}
          aria-pressed={kind === "icmp"}
          onclick={() => selectKind("icmp")}
        >
          <RadioTower size={13} />ICMP
        </button>
      </div>
      <input type="hidden" name="kind" value={kind} />
      <label class="check-name">
        <span>Check name</span><input
          name="checkName"
          required
          minlength="2"
          maxlength="80"
          placeholder="Regional availability"
        />
      </label>
      <ServiceTargetFields
        {kind}
        bind:executor
        {agents}
        pagination={agentPagination}
        agentAnchor="add-check"
      />
      <ServiceRequestFields {kind} {executor} />
      <ServiceScheduleFields {executor} />
      <footer>
        <Button type="submit" disabled={executor === "agent" && agents.length === 0}>
          <ShieldCheck size={14} />Add check
        </Button>
      </footer>
    </form>
  </details>
</section>

<style>
  .add-check {
    margin-top: var(--space-5);
    padding-top: var(--space-4);
    border-top: 1px solid var(--border);
  }

  summary {
    display: inline-flex;
    height: 32px;
    align-items: center;
    gap: var(--space-2);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-button);
    color: var(--text);
    background: var(--surface);
    font-size: var(--text-base);
    font-weight: 600;
    list-style: none;
    cursor: pointer;
    transition:
      border-color 120ms ease,
      background-color 120ms ease;
  }

  summary::-webkit-details-marker {
    display: none;
  }

  summary:hover {
    border-color: var(--border-strong);
    background: var(--surface-subtle);
  }

  form {
    display: grid;
    max-width: 760px;
    gap: var(--space-3);
    margin-top: var(--space-4);
  }

  .result {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-control);
    font-size: var(--text-sm);
  }

  .result--error {
    color: var(--status-down);
    background: var(--status-down-bg);
  }

  .result--success {
    color: var(--status-healthy);
    background: var(--status-healthy-bg);
  }

  footer {
    display: flex;
    justify-content: flex-end;
  }

  @media (prefers-reduced-motion: reduce) {
    summary,
    .segments button {
      transition: none;
    }
  }
</style>
