<script lang="ts">
  import SelectField from "#lib/components/ui/select/select.svelte";
  import { methods } from "#lib/components/services/check-options.ts";
  import { page } from "$app/state";
  import { ChevronLeft, ChevronRight } from "@lucide/svelte";
  import { SvelteURLSearchParams } from "svelte/reactivity";

  let {
    kind,
    executor = $bindable(),
    agents,
    pagination,
    agentAnchor,
  }: {
    kind: "http" | "tcp" | "icmp";
    executor: "cloudflare" | "agent";
    agents: readonly { id: string; name: string }[];
    pagination: { page: number; hasPrevious: boolean; hasNext: boolean };
    agentAnchor: string;
  } = $props();

  let httpWarning = $state<number>();
  let icmpWarning = $state<number>();
  let port = $state(443);
  let serverName = $state("");
  function agentPageHref(value: number): string {
    const params = new SvelteURLSearchParams(page.url.searchParams.toString());
    if (value <= 1) params.delete("agentPage");
    else params.set("agentPage", String(value));
    const query = params.toString();
    return `${page.url.pathname}${query ? `?${query}` : ""}#${agentAnchor}`;
  }
</script>

<div class="fields" class:two={executor === "agent"}>
  <label>
    <span>Executor</span><SelectField
      name="executorKind"
      label="Executor"
      bind:value={executor}
      options={[
        { value: "cloudflare", label: "Cloudflare", disabled: kind === "icmp" },
        { value: "agent", label: "Agent" },
      ]}
    />
  </label>
  {#if executor === "agent"}<label>
      <span>Agent</span><SelectField
        name="executorAgentId"
        value=""
        label="Agent"
        required
        placeholder={agents.length ? "Select machine" : "No Agents available"}
        disabled={!agents.length}
        options={agents.map((agent) => ({ value: agent.id, label: agent.name }))}
      />{#if pagination.hasPrevious || pagination.hasNext}<nav aria-label="Agent pages">
          {#if pagination.hasPrevious}<a href={agentPageHref(pagination.page - 1)}>
              <ChevronLeft size={12} />Previous
            </a>{:else}<span></span>{/if}<strong>
            Page {pagination.page}
          </strong>{#if pagination.hasNext}<a href={agentPageHref(pagination.page + 1)}>
              Next<ChevronRight size={12} />
            </a>{:else}<span></span>{/if}
        </nav>{/if}
    </label>{:else}<input type="hidden" name="executorAgentId" value="" />{/if}
</div>

{#if executor === "agent" && agents.length === 0}<small>
    Enroll an Agent on a machine before using this executor.
  </small>{/if}
<fieldset hidden={kind !== "http"} disabled={kind !== "http"}>
  <div class="fields url-row">
    <label>
      <span>Method</span><SelectField name="method" label="Method" value="GET" options={methods} />
    </label><label>
      <span>URL</span><input
        type="url"
        name="url"
        required
        placeholder="https://api.example.com/health"
      />
    </label>
  </div>
  <div class="fields four">
    <label>
      <span>Expected status</span><input name="expectedStatuses" value="200" required />
    </label><label>
      <span>Warn after, ms</span><input
        type="number"
        name="degradedAfterMs"
        bind:value={httpWarning}
        min="0"
        max="30000"
        placeholder="Optional"
      />
    </label><label>
      <span>Down after, ms</span><input
        type="number"
        name="downAfterMs"
        min={Math.max(0, httpWarning ?? 0)}
        max="30000"
        placeholder="Optional"
      />
    </label>
    <label>
      <span>Redirect limit</span><input
        type="number"
        name="maxRedirects"
        min="0"
        max="3"
        value="3"
      />
    </label>
  </div>
</fieldset>
<fieldset hidden={kind === "http"} disabled={kind === "http"}>
  <div class="fields two">
    <label>
      <span>Hostname or IP</span><input
        name="hostname"
        required
        maxlength="253"
        placeholder="edge.example.com"
      />
    </label>{#if kind === "tcp"}<label>
        <span>Port</span><input
          type="number"
          name="port"
          required
          min="1"
          max="65535"
          bind:value={port}
        />
      </label>{:else}<input type="hidden" name="port" value="" />{/if}
  </div>
  {#if kind === "tcp" && executor === "agent"}
    <label>
      <span>TLS SNI</span><input
        name="serverName"
        bind:value={serverName}
        maxlength="253"
        placeholder="service.example.com"
      />
    </label>
  {:else}<input type="hidden" name="serverName" value="" />{/if}
  {#if kind === "icmp"}<div class="fields two">
      <label>
        <span>Warn after, ms</span><input
          type="number"
          name="degradedAfterMs"
          bind:value={icmpWarning}
          min="0"
          max="30000"
          placeholder="Optional"
        />
      </label><label>
        <span>Down after, ms</span><input
          type="number"
          name="downAfterMs"
          min={Math.max(0, icmpWarning ?? 0)}
          max="30000"
          placeholder="Optional"
        />
      </label>
    </div>{/if}
</fieldset>

<fieldset hidden={kind !== "tcp"} disabled={kind !== "tcp"}>
  <label class="inline-check">
    <input type="checkbox" name="useTls" checked /><span>Use TLS</span>
  </label>
  <div class="fields two">
    <div class="secret-field">
      <label>
        <span>Send payload</span><textarea
          name="tcpPayload"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          rows="2"
          maxlength="4096"></textarea>
      </label><label class="inline-check">
        <input type="checkbox" name="tcpPayloadIsSecret" /> Store as secret
      </label>
    </div>
    <label>
      <span>Expected response prefix</span><textarea
        name="tcpResponsePrefix"
        autocomplete="off"
        autocapitalize="none"
        spellcheck="false"
        rows="2"
        maxlength="4096"></textarea>
    </label>
  </div>
  {#if executor === "agent"}
    <label class="inline-check">
      <input type="checkbox" name="tlsVerify" checked /><span>Verify TLS certificates</span>
    </label>
    <input type="hidden" name="tlsVerify" value="off" />
  {:else}<input type="hidden" name="tlsVerify" value="on" />{/if}
</fieldset>

<style>
  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
    min-width: 0;
  }
  fieldset:not([hidden]) {
    display: grid;
    gap: 16px;
  }

  nav {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: var(--space-2);
    margin-top: var(--space-1);
    color: var(--text-faint);
    font-size: var(--text-xs);
  }
  nav a {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    color: var(--accent);
    text-decoration: none;
  }
  nav a:hover {
    color: var(--accent-hover);
  }
  nav a:last-child {
    justify-self: end;
  }
  nav strong {
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
  .secret-field {
    display: grid;
    min-width: 0;
    gap: var(--space-1);
  }
</style>
