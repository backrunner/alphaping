<script lang="ts">
  import { saveForm } from "#lib/components/ui/save-form.ts";
  import "./create-form.css";
  import Button from "#lib/components/ui/button/button.svelte";

  let {
    localNow,
    localTomorrow,
    timezoneOffsetMinutes,
    error,
    oncancel,
  }: {
    localNow: string;
    localTomorrow: string;
    timezoneOffsetMinutes: number;
    error?: string;
    oncancel: () => void;
  } = $props();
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
    <input type="hidden" name="timezoneOffsetMinutes" value={timezoneOffsetMinutes} />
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
        <span>Visibility</span><select name="visibility">
          <option value="public">Public</option><option value="authenticated">
            Signed-in users
          </option><option value="private">Administrators</option>
        </select>
      </label>
    </div>
    <label>
      <span>Message</span><textarea name="body" required maxlength="4000" rows="3"></textarea>
    </label>
    <div class="fields three">
      <label>
        <span>Severity</span><select name="severity">
          <option value="info">Information</option><option value="maintenance">
            Maintenance
          </option><option value="minor">Minor</option><option value="major">Major</option><option
            value="critical"
          >
            Critical
          </option>
        </select>
      </label>
      <label>
        <span>Starts</span><input type="datetime-local" name="startsAt" value={localNow} required />
      </label>
      <label>
        <span>Expires</span><input
          type="datetime-local"
          name="expiresAt"
          value={localTomorrow}
          required
        />
      </label>
    </div>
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
