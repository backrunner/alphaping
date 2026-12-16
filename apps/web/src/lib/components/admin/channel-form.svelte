<script lang="ts" module>
  export const providerOptions = [
    { value: "resend", label: "Resend" },
    { value: "smtp", label: "SMTP via HTTPS relay" },
    { value: "discord", label: "Discord" },
    { value: "telegram", label: "Telegram" },
    { value: "slack", label: "Slack" },
    { value: "alphapush", label: "AlphaPush" },
    { value: "bark", label: "Bark" },
  ];
</script>

<script lang="ts">
  import { enhance } from "$app/forms";
  import Button from "#lib/components/ui/button/button.svelte";
  import SelectInput from "#lib/components/ui/select/select.svelte";
  let {
    oncancel,
    oncreated,
    existing,
  }: { oncancel: () => void; oncreated: () => void; existing: boolean } = $props();
  let selectedProvider = $state("resend");
  let saving = $state(false);
  let error = $state("");
</script>

<form
  class="editor"
  method="POST"
  action="?/createChannel"
  aria-busy={saving}
  use:enhance={({ cancel }) => {
    if (saving) {
      cancel();
      return;
    }
    saving = true;
    error = "";
    return async ({ result, update }) => {
      try {
        if (result.type === "failure") {
          error = String(result.data?.message ?? "Could not add channel.");
          return;
        }
        await update({ reset: false });
        if (result.type === "success") oncreated();
      } finally {
        saving = false;
      }
    };
  }}
>
  <div class="fields two">
    <label>
      <span>Provider</span>
      <SelectInput
        name="provider"
        value={selectedProvider}
        options={providerOptions}
        label="Notification provider"
        onvaluechange={(value) => (selectedProvider = value)}
      />
    </label>
    <label>
      Channel name<input name="name" maxlength="80" required placeholder="On-call operations" />
    </label>
    {#key selectedProvider}
      {#if selectedProvider === "resend"}
        <label>
          <span>API key</span><input
            name="apiKey"
            type="password"
            required
            autocomplete="new-password"
          />
        </label>
        <label>
          <span>Sender</span><input
            name="from"
            required
            placeholder="AlphaPing <alerts@example.com>"
          />
        </label>
        <label>
          <span>Recipients</span><textarea
            name="recipients"
            required
            rows="3"
            placeholder="ops@example.com"></textarea><small>
            Up to 20 addresses, separated by commas or line breaks.
          </small>
        </label>
        <label><span>Reply-to (optional)</span><input name="replyTo" type="email" /></label>
      {:else if selectedProvider === "smtp"}
        <label>
          <span>HTTPS relay URL</span><input
            name="relayUrl"
            type="url"
            required
            placeholder="https://relay.example.com/send"
          />
        </label>
        <label>
          <span>Relay token (optional)</span><input
            name="relayToken"
            type="password"
            autocomplete="new-password"
          />
        </label>
        <label>
          <span>Sender</span><input name="from" required placeholder="alerts@example.com" />
        </label>
        <label>
          <span>Recipients</span><textarea
            name="recipients"
            required
            rows="3"
            placeholder="ops@example.com"></textarea><small>
            Up to 20 addresses, separated by commas or line breaks.
          </small>
        </label>
      {:else if selectedProvider === "discord" || selectedProvider === "slack"}
        <label>
          <span>Webhook URL</span><input
            name="webhookUrl"
            type="password"
            required
            autocomplete="new-password"
          />
        </label>
      {:else if selectedProvider === "telegram"}
        <label>
          <span>Bot token</span><input
            name="botToken"
            type="password"
            required
            autocomplete="new-password"
          />
        </label>
        <label><span>Chat ID</span><input name="chatId" required /></label>
      {:else}
        <label>
          <span>{selectedProvider === "alphapush" ? "Push token" : "Device key"}</span><input
            name={selectedProvider === "alphapush" ? "pushToken" : "deviceKey"}
            type="password"
            required
            autocomplete="new-password"
          />
        </label>
        <label>
          <span>
            {selectedProvider === "alphapush" ? "AlphaPush URL" : "Endpoint (optional)"}
          </span><input
            name="endpoint"
            type="url"
            required={selectedProvider === "alphapush"}
            placeholder={selectedProvider === "alphapush"
              ? "https://push.example.com"
              : "https://api.day.app"}
          />
        </label>
        <label>
          <span>Group (optional)</span><input name="group" maxlength="80" placeholder="AlphaPing" />
        </label>
      {/if}
    {/key}
  </div>
  {#if error}<p class="notice" role="alert">{error}</p>{/if}
  <footer>
    <span class="hint">
      Credentials are write-only. You can change the channel name and status later.
    </span>
    {#if existing}<Button variant="secondary" onclick={oncancel} disabled={saving}>
        Cancel
      </Button>{/if}
    <Button type="submit" disabled={saving}>{saving ? "Adding…" : "Add channel"}</Button>
  </footer>
</form>

<style>
  form {
    margin-top: 16px;
  }
  .fields label:has(textarea) {
    grid-column: 1/-1;
  }
</style>
