<script lang="ts">
  import { Check, Clock3, TriangleAlert, Wrench, X } from "@lucide/svelte";
  import type { PublicStatusOverallState } from "#lib/public-status-view.ts";

  let { state }: { state: PublicStatusOverallState } = $props();
  const icons = {
    healthy: Check,
    maintenance: Wrench,
    unknown: Clock3,
    degraded: TriangleAlert,
    down: X,
  };
  const Icon = $derived(icons[state]);
</script>

<div class="art" aria-hidden="true">
  <div class="orbit">
    <span class="ring far"><i></i></span>
    <span class="ring near"><i></i><i></i></span>
    <span class="ticks"></span>
    <span class={`signal ${state}`}>
      <Icon size={48} strokeWidth={state === "healthy" ? 2.6 : 2} />
    </span>
  </div>
</div>

<style>
  .art {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: inherit;
    pointer-events: none;
  }
  .art::before {
    content: "";
    position: absolute;
    inset: 0 0 0 48%;
    background: radial-gradient(
        circle,
        color-mix(in srgb, var(--accent) 16%, transparent) 0.8px,
        transparent 1px
      )
      0 0 / 14px 14px;
    mask-image: linear-gradient(90deg, transparent, black 56%);
  }
  .orbit {
    position: absolute;
    display: grid;
    place-items: center;
    top: 50%;
    left: 82%;
    width: 348px;
    aspect-ratio: 1;
    transform: translate(-50%, -50%);
  }
  .ring,
  .ticks,
  .signal,
  i {
    position: absolute;
    border-radius: 50%;
  }
  .ring {
    border: 1px solid color-mix(in srgb, var(--accent) 21%, transparent);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.24);
  }
  .far {
    inset: 0;
    transform: rotate(-22deg);
  }
  .near {
    inset: 17%;
    transform: rotate(36deg);
    background: linear-gradient(
      120deg,
      color-mix(in srgb, var(--surface) 36%, transparent),
      transparent
    );
  }
  i {
    top: 50%;
    left: 0;
    transform: translate(-50%, -50%);
    width: 12px;
    aspect-ratio: 1;
    border: 2px solid var(--surface);
    background: linear-gradient(var(--palette-dark), var(--palette-light));
    box-shadow:
      0 0 0 5px color-mix(in srgb, var(--accent) 9%, transparent),
      0 2px 6px color-mix(in srgb, var(--accent) 32%, transparent);
  }
  .near i:last-child {
    left: 100%;
    width: 16px;
    background: linear-gradient(var(--palette-companion), var(--palette-light));
  }
  .ticks {
    inset: 26%;
    background: repeating-conic-gradient(var(--accent) 0deg 0.9deg, transparent 1deg 5deg);
    mask-image: radial-gradient(
      circle closest-side,
      transparent 90%,
      black 91% 98%,
      transparent 99%
    );
    opacity: 0.28;
  }
  .signal {
    --signal: var(--status-healthy);
    inset: 36%;
    display: grid;
    place-items: center;
    color: var(--accent-ink);
    background: var(--signal);
    background:
      linear-gradient(150deg, color-mix(in oklch, var(--signal), white 22%), transparent 55%),
      linear-gradient(
        160deg,
        oklch(from var(--signal) calc(l + 0.1) calc(c * 1.22) h),
        var(--signal) 90%
      );
    box-shadow:
      inset 0 2px 2px rgb(255 255 255 / 0.48),
      inset 0 -2px 2px rgb(0 0 0 / 0.1),
      0 5px 12px color-mix(in srgb, var(--signal) 25%, transparent),
      0 16px 32px -8px color-mix(in srgb, var(--signal) 32%, transparent);
  }
  .signal::before {
    content: "";
    position: absolute;
    inset: -14%;
    border-radius: inherit;
    border: 1px solid color-mix(in srgb, var(--surface) 78%, transparent);
    background: linear-gradient(
      160deg,
      color-mix(in srgb, var(--surface) 80%, transparent),
      color-mix(in srgb, var(--surface) 30%, transparent)
    );
    box-shadow: 0 12px 30px color-mix(in srgb, var(--accent) 14%, transparent);
    z-index: -1;
  }
  .down {
    --signal: var(--status-down);
  }
  .unknown {
    --signal: var(--status-offline);
  }
  .maintenance {
    --signal: var(--status-maintenance);
  }
  .degraded {
    --signal: var(--status-degraded);
  }
  @media (max-width: 900px) {
    .orbit {
      width: 270px;
      left: 84%;
    }
    .signal :global(svg) {
      width: 38px;
      height: 38px;
    }
  }
  @media (max-width: 620px) {
    .orbit {
      width: 142px;
      top: 42px;
      left: auto;
      right: 44px;
      transform: translate(50%, -50%);
    }
    .ring,
    .ticks,
    .art::before {
      display: none;
    }
    .signal :global(svg) {
      width: 22px;
      height: 22px;
    }
  }
  @media (max-width: 560px) {
    .orbit {
      top: 32px;
      right: 36px;
      width: 114px;
    }
  }
</style>
