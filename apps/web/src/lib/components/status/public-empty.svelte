<script lang="ts">
  import type { Snippet } from "svelte";
  import { Layers, Radio, Server } from "@lucide/svelte";

  let {
    title,
    description,
    children,
  }: {
    title: string;
    description: string;
    children: Snippet;
  } = $props();
</script>

<header class="empty">
  <div class="art" aria-hidden="true">
    <div class="orbit">
      <span class="satellite"><Server size={22} strokeWidth={1.7} /></span>
      <span class="satellite"><Layers size={22} strokeWidth={1.7} /></span>
    </div>
    <div class="stack">
      <span class="plate base"></span>
      <span class="plate"></span>
      <span class="plate signal"><Radio size={64} strokeWidth={1.75} /></span>
    </div>
  </div>
  <h1>{title}</h1>
  <p>{description}</p>
  {@render children()}
</header>

<style>
  .empty {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 16px 0 56px;
    text-align: center;
  }
  h1 {
    margin: 12px 0 0;
    font-weight: 610;
    font-size: 36px;
    line-height: 1.2;
    text-wrap: balance;
  }
  p {
    max-width: 46ch;
    margin: 12px 0 24px;
    color: var(--text-muted);
    font-size: 16px;
    line-height: 1.6;
    text-wrap: balance;
  }

  .art {
    --line: color-mix(in srgb, var(--accent) 24%, transparent);
    display: grid;
    place-items: center;
    position: relative;
    width: min(100%, 640px);
    height: 220px;
    pointer-events: none;
    flex: none;
  }
  .art::before {
    content: "";
    position: absolute;
    inset: -28% 0 -12%;
    background:
      radial-gradient(circle, var(--line) 0.9px, transparent 1px) center / 16px 16px,
      radial-gradient(
        ellipse at 63% 47%,
        color-mix(in srgb, var(--palette-companion) 24%, transparent),
        transparent 49%
      ),
      radial-gradient(
        ellipse at 39% 55%,
        color-mix(in srgb, var(--accent) 15%, transparent),
        transparent 54%
      );
    mask-image: radial-gradient(ellipse closest-side, black 30%, transparent);
  }
  .orbit {
    position: absolute;
    width: min(80%, 360px);
    height: 116px;
    border-radius: 50%;
    border: 1px solid var(--line);
    transform: rotate(-12deg);
  }
  .orbit::before,
  .orbit::after {
    content: "";
    position: absolute;
    border-radius: inherit;
  }
  .orbit::before {
    inset: -18% -9%;
    border: 1px dashed var(--line);
    opacity: 0.7;
  }
  .orbit::after {
    box-sizing: border-box;
    width: 13px;
    aspect-ratio: 1;
    left: 16%;
    top: 13.5%;
    transform: translate(-50%, -50%);
    background: linear-gradient(var(--palette-dark), var(--palette-light));
    border: 2px solid var(--surface);
    box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 9%, transparent);
  }
  .satellite {
    display: grid;
    place-items: center;
    position: absolute;
    width: 46px;
    aspect-ratio: 1;
    top: 50%;
    left: 0;
    transform: translate(-50%, -50%) rotate(4deg);
    border-radius: var(--radius-card);
    background: linear-gradient(145deg, var(--surface) 45%, var(--accent-soft));
    color: var(--accent);
    border: 1px solid color-mix(in srgb, var(--accent) 12%, var(--border));
    box-shadow:
      var(--shadow-card),
      inset 0 -2px 1px var(--accent-soft);
  }
  .satellite:last-child {
    left: 100%;
    transform: translate(-50%, -50%) rotate(22deg);
  }
  .stack {
    display: grid;
    place-items: center;
    position: relative;
    width: 118px;
    aspect-ratio: 1;
  }
  .plate {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    transform: scaleY(0.6) rotate(45deg);
    border-radius: var(--radius-hero);
    border: 2px solid color-mix(in srgb, var(--accent) 18%, var(--surface));
    background: linear-gradient(
      135deg,
      var(--accent-soft),
      color-mix(in srgb, var(--accent) 5%, var(--surface))
    );
    box-shadow:
      5px 5px 0 color-mix(in srgb, var(--accent) 25%, var(--surface)),
      14px 14px 20px color-mix(in srgb, var(--palette-light) 24%, transparent);
  }
  .base {
    translate: 0 28px;
    opacity: 0.62;
  }
  .signal {
    translate: 0 -28px;
    color: white;
    border-color: rgb(255 255 255 / 35%);
    background: linear-gradient(145deg, var(--palette-companion) -14%, var(--palette-light) 84%);
    box-shadow:
      inset 1px 1px 6px rgb(255 255 255 / 32%),
      5px 5px 0 var(--palette-hover),
      15px 15px 22px color-mix(in srgb, var(--palette-light) 43%, transparent);
  }
  .signal :global(svg) {
    transform: rotate(-45deg);
  }
  @media (max-width: 560px) {
    .art {
      height: 176px;
    }
    .stack {
      transform: scale(0.8);
    }
    .orbit {
      height: 100px;
      width: min(80%, calc(100% - 72px));
    }
    .satellite {
      width: 38px;
    }
    h1 {
      font-size: 28px;
    }
    p {
      font-size: 15px;
    }
  }
  @media (max-width: 355px) {
    h1 {
      font-size: 25px;
    }
  }
</style>
