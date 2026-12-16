<script lang="ts">
  import { validity } from "#lib/components/ui/validity.ts";
  import {
    formatLocalDateTimeInput,
    localDateTime,
    announcementEndError,
  } from "#lib/utils/format.ts";
  import SelectField from "#lib/components/ui/select/select.svelte";
  import { saveForm } from "#lib/components/ui/save-form.ts";
  import "./create-form.css";
  import Button from "#lib/components/ui/button/button.svelte";

  let {
    error,
    oncancel,
  }: {
    error?: string;
    oncancel: () => void;
  } = $props();
  let startsAt = $state(formatLocalDateTimeInput(Date.now()));
  const start = $derived(localDateTime(startsAt));
  let expiresAt = $state(formatLocalDateTimeInput(Date.now() + 86_400_000));
  const end = $derived(localDateTime(expiresAt));
  const endError = $derived(end.error || announcementEndError(start.timestamp, end.timestamp));
  const errorId = $props.id();
</script>

<section
  id="create-announcement-panel"
  class="incident-create"
  aria-labelledby="create-announcement-title"
>
  <header>
    <div>
      <h2 id="create-announcement-title">Publish announcement</h2>
      <span>It disappears immediately at the expiry time.</span>
    </div>
  </header>
  <form class="editor" use:saveForm={{ onSuccess: oncancel }} method="POST" action="?/announcement">
    <input type="hidden" name="timezoneOffsetMinutes" value={start.offset} />
    <input type="hidden" name="expiresTimezoneOffsetMinutes" value={end.offset} />
    {#if error}<p class="form-error" role="alert">{error}</p>{/if}
    <div class="fields two">
      <label>
        <span>Title</span><input
          name="title"
          required
          maxlength="120"
          placeholder="Scheduled database maintenance"
        />
      </label>
      <label>
        <span>Visibility</span><SelectField
          name="visibility"
          label="Visibility"
          value="public"
          options={[
            { value: "public", label: "Public" },
            { value: "authenticated", label: "Signed-in users" },
            { value: "private", label: "Administrators" },
          ]}
        />
      </label>
    </div>
    <label>
      <span>Message</span><textarea name="body" required maxlength="4000" rows="3"></textarea>
    </label>
    <div class="fields three">
      <label>
        <span>Severity</span><SelectField
          name="severity"
          label="Severity"
          value="info"
          options={[
            { value: "info", label: "Information" },
            { value: "maintenance", label: "Maintenance" },
            { value: "minor", label: "Minor" },
            { value: "major", label: "Major" },
            { value: "critical", label: "Critical" },
          ]}
        />
      </label>
      <label>
        <span>Starts</span><input
          type="datetime-local"
          name="startsAt"
          bind:value={startsAt}
          use:validity={start.error}
          required
        />
      </label>
      <label>
        <span>Expires</span><input
          type="datetime-local"
          name="expiresAt"
          bind:value={expiresAt}
          use:validity={endError}
          aria-invalid={!!endError}
          aria-describedby={endError ? errorId : undefined}
          required
        />
      </label>
    </div>
    {#if endError}<p id={errorId} class="hint invalid" aria-live="polite">{endError}</p>{/if}
    <div class="actions">
      <Button type="submit">Publish announcement</Button><Button
        type="button"
        variant="secondary"
        onclick={oncancel}
      >
        Cancel
      </Button>
    </div>
  </form>
</section>
