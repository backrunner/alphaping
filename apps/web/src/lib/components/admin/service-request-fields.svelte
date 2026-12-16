<script lang="ts">
  import SelectField from "#lib/components/ui/select/select.svelte";
  import {
    responseLimits,
    assertionSources,
    assertionOperators,
    failureStates,
  } from "#lib/components/services/check-options.ts";
  import Disclosure from "#lib/components/ui/disclosure.svelte";
  let { kind, executor }: { kind: "http" | "tcp" | "icmp"; executor: "cloudflare" | "agent" } =
    $props();

  type Assertion = {
    id: number;
    source: "header" | "jsonpath" | "body";
    operator: "exists" | "equals" | "contains" | "matches" | "type" | "greater_than" | "less_than";
  };

  let assertions = $state<Assertion[]>([]);
  let nextAssertionId = 0;

  function addAssertion() {
    if (assertions.length < 20) {
      assertions = [...assertions, { id: nextAssertionId, source: "body", operator: "contains" }];
      nextAssertionId += 1;
    }
  }

  function removeAssertion(index: number) {
    assertions = assertions.filter((_, current) => current !== index);
  }
</script>

<Disclosure variant="group" hidden={kind !== "http"}>
  {#snippet label()}Request and assertions{/snippet}
  <fieldset disabled={kind !== "http"}>
    <div class="fields two">
      <label>
        <span>Request headers</span><textarea
          name="requestHeaders"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          rows="3"
          placeholder="Accept: application/json"></textarea>
      </label><label>
        <span>Secret request headers</span><textarea
          name="secretRequestHeaders"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          rows="3"
          placeholder="Authorization: Bearer ..."></textarea>
      </label>
    </div>
    <div class="secret-field">
      <label>
        <span>Request body</span><textarea
          name="requestBody"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          rows="3"
          maxlength="16384"></textarea>
      </label><label class="inline-check">
        <input type="checkbox" name="requestBodyIsSecret" /> Store as secret
      </label>
    </div>
    <div class="fields two">
      <label>
        <span>Response limit</span><SelectField
          name="maxResponseBytes"
          label="Response limit"
          value="65536"
          options={responseLimits}
        />
      </label>
      {#if executor === "agent"}
        <label class="inline-check">
          <input type="checkbox" name="tlsVerify" checked /><span>Verify TLS certificates</span>
        </label>
        <input type="hidden" name="tlsVerify" value="off" />
      {:else}<input type="hidden" name="tlsVerify" value="on" />{/if}
    </div>

    <div class="assertions">
      <div class="assertions__header">
        <span>Response assertions ({assertions.length}/20)</span>
        <button type="button" onclick={addAssertion} disabled={assertions.length >= 20}>
          Add assertion
        </button>
      </div>
      {#each assertions as assertion, index (assertion.id)}
        <div class="assertion">
          <div class="fields two">
            <label>
              <span>Source</span><SelectField
                name="assertionSource"
                label="Source"
                bind:value={assertion.source}
                options={assertionSources}
              />
            </label><label>
              <span>Operator</span><SelectField
                name="assertionOperator"
                label="Operator"
                bind:value={assertion.operator}
                options={assertionOperators}
              />
            </label>
          </div>
          <div class="fields two">
            <label>
              <span>Selector</span><input
                name="assertionSelector"
                required={assertion.source !== "body"}
                placeholder={assertion.source === "jsonpath" ? "$.data.ready" : "x-release"}
              />
            </label><label><span>Expected value</span><input name="assertionExpected" /></label>
          </div>
          <div class="assertion__footer">
            <label>
              <span>Failure state</span><SelectField
                name="assertionSeverity"
                value="down"
                label="Failure state"
                options={failureStates}
              />
            </label>
            <button type="button" onclick={() => removeAssertion(index)}>Remove</button>
          </div>
        </div>
      {:else}<p class="empty">No response assertions.</p>{/each}
    </div>
  </fieldset>
  {#if kind !== "http"}
    <input type="hidden" name="requestHeaders" value="" /><input
      type="hidden"
      name="secretRequestHeaders"
      value=""
    /><input type="hidden" name="requestBody" value="" /><input
      type="hidden"
      name="maxResponseBytes"
      value="65536"
    />{#if kind === "icmp"}<input type="hidden" name="tlsVerify" value="on" />{/if}
  {/if}
</Disclosure>

<style>
  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
    min-width: 0;
    display: grid;
    gap: 12px;
  }
  .fields,
  .assertions,
  .assertion {
    display: grid;
    gap: var(--space-2);
  }

  .fields.two {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .assertions {
    padding-top: var(--space-1);
  }

  .assertions__header,
  .assertion__footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .assertions__header {
    color: var(--text-muted);
    font-size: var(--text-xs);
    font-weight: 620;
  }

  .assertions button,
  .assertion__footer button {
    min-height: 28px;
    padding-inline: 8px;
    border-radius: var(--radius-control);
    border: 0;
    color: var(--accent);
    background: transparent;
    font: inherit;
    font-size: var(--text-xs);
    cursor: pointer;
  }

  .assertions button:hover,
  .assertion__footer button:hover {
    background: var(--accent-soft);
    color: var(--accent-hover);
  }

  .assertions button:disabled {
    cursor: not-allowed;
    opacity: 0.45;
  }

  .assertion {
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-control);
    background: var(--surface-subtle);
  }

  .assertion__footer {
    align-items: flex-end;
  }

  .assertion__footer label {
    width: min(180px, 100%);
  }

  .empty {
    margin: 0;
    color: var(--text-faint);
    font-size: var(--text-xs);
  }

  .secret-field {
    display: grid;
    min-width: 0;
    gap: var(--space-1);
  }
</style>
