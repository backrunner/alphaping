<script lang="ts">
  let {
    setup = false,
    name = $bindable(""),
    slug = $bindable(""),
  }: { setup?: boolean; name?: string; slug?: string } = $props();
  let edited = $state(false);
  function suggest(value: string) {
    if (edited) return;
    slug = value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 48)
      .replace(/^-|-$/g, "");
  }
</script>

<label class="field">
  <span>Workspace name</span>
  <input
    name={setup ? "workspaceName" : "name"}
    placeholder="Operations"
    bind:value={name}
    oninput={(event) => suggest(event.currentTarget.value)}
    autocomplete="organization"
    required
    minlength="2"
    maxlength="80"
    pattern=".*\S.*\S.*"
  />
</label>
<div class="field">
  <label for="workspace-path">Workspace URL</label>
  <div class="path">
    <span aria-hidden="true">/</span>
    <input
      id="workspace-path"
      name={setup ? "workspaceSlug" : "slug"}
      bind:value={slug}
      oninput={() => (edited = true)}
      required
      minlength="3"
      maxlength="48"
      autocapitalize="none"
      spellcheck="false"
      placeholder="operations"
      autocomplete="off"
      pattern="[a-z0-9](?:[a-z0-9]|-)+[a-z0-9]"
      aria-describedby="path-help"
    />
  </div>
  <span class="hint" id="path-help">
    Use 3–48 lowercase letters, digits or hyphens. Start and end with a letter or digit.
  </span>
</div>

<style>
  .path {
    position: relative;
  }
  .path input:not([type="hidden"]) {
    font-family: var(--font-mono);
    padding-left: 27px;
  }
  .path span {
    position: absolute;
    top: 50%;
    left: 12px;
    transform: translateY(-50%);
    font: 15px var(--font-mono);
    color: var(--text-muted);
    pointer-events: none;
  }
</style>
