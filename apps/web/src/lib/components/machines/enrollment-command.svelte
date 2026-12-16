<script lang="ts">
  import {
    AppWindow,
    Check,
    ChevronDown,
    ChevronRight,
    Clock,
    Copy,
    ExternalLink,
    KeyRound,
    Terminal,
  } from "@lucide/svelte";
  import { onDestroy } from "svelte";
  import { installCommand as buildInstallCommand } from "#lib/install-command.ts";

  import { highlightInstallCommand } from "#lib/install-highlight.ts";
  import Button from "#lib/components/ui/button/button.svelte";

  let {
    machineId,
    tokenId,
    token,
    expiresAt,
    ingestOrigin,
    installOrigin,
    checksums,
    manageHref,
  }: {
    machineId: string;
    tokenId: string;
    token: string;
    expiresAt: number;
    ingestOrigin: string;
    installOrigin: string;
    checksums: Record<"unix" | "windows", string>;
    manageHref: string;
  } = $props();

  let showDetails = $state(false);
  let field: HTMLDivElement;
  let copied = $state(false);
  let copyError = $state("");
  let copyTimer: ReturnType<typeof setTimeout> | undefined;
  let installMode = $state<"unix" | "windows">("unix");
  const installCommand = $derived(
    buildInstallCommand(installMode, {
      machineId,
      token,
      ingestOrigin,
      installOrigin,
      checksum: checksums[installMode],
    }),
  );
  const scriptPath = $derived(installMode === "windows" ? "/install.ps1" : "/install.sh");

  const parts = $derived(highlightInstallCommand(installMode, installCommand));

  function selectCommand() {
    field.focus();
    window.getSelection()?.selectAllChildren(field);
  }

  function handleKeydown(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
      event.preventDefault();
      selectCommand();
    }
  }

  function formatExpiry(timestamp: number): string {
    return `${new Date(timestamp).toISOString().slice(0, 16).replace("T", " ")} UTC`;
  }

  function selectInstallMode(mode: "unix" | "windows") {
    if (mode === installMode) return;
    installMode = mode;
    field.scrollTop = 0;
    copied = false;
    copyError = "";
    clearTimeout(copyTimer);
  }

  async function copyInstallCommand() {
    const command = installCommand;
    copied = false;
    copyError = "";
    clearTimeout(copyTimer);
    try {
      await navigator.clipboard.writeText(command);
      if (command !== installCommand) return;
      copied = true;
      copyTimer = setTimeout(() => (copied = false), 1_500);
    } catch {
      if (command !== installCommand) return;
      selectCommand();
      copyError = "Clipboard unavailable. Copy the selected command manually.";
    }
  }
  onDestroy(() => clearTimeout(copyTimer));
</script>

<section class="enrollment">
  <header>
    <h2>Install the Agent</h2>
    <span class="expiry">
      <Clock size={14} /><span>
        Single-use token expires <time datetime={new Date(expiresAt).toISOString()}>
          {formatExpiry(expiresAt)}
        </time>
      </span>
    </span>
  </header>

  <div class="toolbar">
    <div class="modes" role="group" aria-label="Installation platform">
      <button
        type="button"
        aria-pressed={installMode === "unix"}
        onclick={() => selectInstallMode("unix")}
      >
        <Terminal size={15} />Linux / macOS
      </button>
      <button
        type="button"
        aria-pressed={installMode === "windows"}
        onclick={() => selectInstallMode("windows")}
      >
        <AppWindow size={15} />Windows
      </button>
    </div>
    <p>
      {installMode === "windows"
        ? "Run PowerShell 5.1+ as Administrator. Requires Windows 10 or Server 2016 or later (x64 or ARM64)."
        : "Run in a shell as root or with sudo. Requires Linux (systemd or OpenRC) or macOS 11+ (x64 or ARM64)."}
    </p>
    <Button onclick={copyInstallCommand}>
      {#if copied}<Check size={15} />{:else}<Copy size={15} />{/if}
      <span aria-live="polite">{copied ? "Copied" : "Copy command"}</span>
    </Button>
  </div>
  {#if copyError}<p class="copy-error" role="alert">{copyError}</p>{/if}
  <div class="command-frame">
    <div
      class="source"
      bind:this={field}
      role="textbox"
      aria-readonly="true"
      aria-multiline="true"
      aria-label="Verified Agent installation command"
      tabindex="0"
      onkeydown={handleKeydown}
    >
      {#each parts as part}<span class={part.kind}>{part.text}</span>{/each}
    </div>
  </div>

  <footer>
    <a href={`${installOrigin}${scriptPath}`} target="_blank" rel="noreferrer">
      <ExternalLink size={14} />View script
    </a>
    <button type="button" aria-expanded={showDetails} onclick={() => (showDetails = !showDetails)}>
      {#if showDetails}<ChevronDown size={14} />{:else}<ChevronRight size={14} />{/if}
      Verification details
    </button>
    <a href={manageHref}><KeyRound size={14} />Manage token</a>
    {#if showDetails}
      <dl>
        <dt>Script SHA-256</dt>
        <dd>{checksums[installMode]}</dd>
        <dt>Token ID</dt>
        <dd>{tokenId}</dd>
      </dl>
    {/if}
  </footer>
</section>

<style>
  .enrollment {
    container-type: inline-size;
    min-width: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius-panel);
    background: var(--surface);
    padding: var(--panel-space, 20px);
  }
  header,
  .expiry,
  .modes,
  .modes button,
  footer,
  a {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  header,
  footer {
    flex-wrap: wrap;
    justify-content: space-between;
  }
  h2 {
    margin: 0;
    font-size: var(--text-lg);
    font-weight: 600;
  }
  .expiry,
  p,
  footer {
    font-size: var(--text-sm);
    line-height: var(--leading-sm);
    color: var(--text-muted);
  }
  .expiry {
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
  }
  .toolbar {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 10px;
    margin: 18px 0 12px;
  }
  .toolbar :global(.button) {
    min-width: 158px;
  }
  .modes {
    justify-self: start;
    background: var(--surface-subtle);
    padding: 3px;
    gap: 2px;
    border-radius: var(--radius-control);
  }
  .modes button {
    justify-content: center;
    min-height: 30px;
    padding: 0 12px;
    border: 1px solid transparent;
    border-radius: 6px;
    color: var(--text-muted);
    background: transparent;
    font-size: var(--text-sm);
    cursor: pointer;
  }
  .modes button:hover {
    color: var(--text);
  }
  .modes button[aria-pressed="true"] {
    color: var(--text);
    background: var(--surface);
    border-color: var(--border);
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.08);
    font-weight: 600;
  }
  p {
    margin: 0;
    grid-column: 1/-1;
    grid-row: 2;
  }
  .copy-error {
    color: var(--status-down);
    margin-bottom: 8px;
  }
  time {
    white-space: nowrap;
  }
  .command-frame {
    border: 1px solid var(--border);
    padding-block: 10px;
    border-radius: var(--radius-control);
    background: var(--bg);
  }
  .source {
    height: 140px;
    overflow: auto;
    user-select: text;
    cursor: text;
    display: block;
    width: 100%;
    min-height: 120px;
    margin: 0;
    max-height: 65vh;
    resize: vertical;
    border: 0;
    padding: 0 14px;
    color: var(--text);
    background: var(--bg);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    line-height: 20px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .source:focus-visible {
    outline: 2px solid var(--focus-ring);
  }
  .keyword {
    color: light-dark(#8342a0, #d6abff);
  }
  .source .command {
    color: light-dark(#185da1, #8cc4ff);
  }
  .string {
    color: light-dark(#176a4c, #8bdab1);
  }
  .variable,
  .number {
    color: light-dark(#945017, #f4b780);
  }
  .option {
    color: light-dark(#146774, #87ced8);
  }
  footer {
    margin-top: 12px;
    justify-content: flex-start;
    gap: 4px 20px;
  }
  a,
  footer button {
    color: inherit;
    text-decoration: none;
    cursor: pointer;
    line-height: 30px;
  }
  a:hover,
  footer button:hover {
    color: var(--accent);
  }
  a:last-of-type {
    margin-left: auto;
  }
  footer button {
    display: flex;
    align-items: center;
    gap: 4px;
    border: 0;
    background: none;
    padding: 0;
  }
  dl {
    width: 100%;
    display: grid;
    grid-template-columns: auto 1fr;
    margin: 6px 0 0;
    gap: 6px 16px;
  }
  dd {
    margin: 0;
    font: var(--text-xs)/20px var(--font-mono);
    overflow-wrap: anywhere;
  }
  @container (max-width: 490px) {
    .toolbar,
    dl {
      grid-template-columns: minmax(0, 1fr);
    }
    .modes {
      justify-self: stretch;
    }
    .modes button {
      flex: 1 auto;
      padding: 0 4px;
      min-height: 36px;
    }
    footer {
      column-gap: 8px;
    }
    footer button {
      order: 1;
      width: 100%;
    }
    dl {
      order: 2;
    }
  }
</style>
