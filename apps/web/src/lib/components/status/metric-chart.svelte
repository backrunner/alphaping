<script lang="ts">
  import type { Snippet } from "svelte";
  import {
    bucketTime,
    chartValue,
    plot,
    statistics,
    type ChartSeries,
    type ChartUnit,
    type ChartWindow,
  } from "#lib/public-chart.ts";

  let {
    title,
    series,
    unit,
    window,
    cursor = $bindable(),
    ceiling = 0,
    current,
    caption,
    color = "var(--chart-primary)",
  }: {
    title: string;
    series: readonly ChartSeries[];
    unit: ChartUnit;
    window: ChartWindow;
    cursor: number | null;
    ceiling?: number;
    current: Snippet;
    caption: string;
    color?: string;
  } = $props();

  const id = $props.id();
  const stats = $derived(series.map((item) => statistics(item.values)));
  const hasPoints = $derived(stats.some(Boolean));
  const max = $derived(Math.max(ceiling, 1, ...stats.map((item) => item?.peak ?? 0)));
  const paths = $derived(series.map((item) => plot(item.values, max)));
  const index = $derived(cursor ?? window.count - 1);
  const percent = $derived((100 * index) / (window.count - 1));
  const time = $derived(bucketTime(window, index, true));
  const readings = $derived(
    series
      .map((item) => {
        const value = item.values[index];
        return `${item.label} ${value == null ? "No data" : chartValue(value, unit)}`;
      })
      .join(", "),
  );

  function point(event: PointerEvent & { currentTarget: HTMLInputElement }) {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    cursor = Math.round(ratio * (window.count - 1));
  }
</script>

<article aria-labelledby={id} style:--line={color}>
  <header>
    <h3 {id}>{title}</h3>
    {#if hasPoints}<span>{caption}</span>{/if}
  </header>
  <div class="current" class:single={!hasPoints}>{@render current()}</div>
  {#if hasPoints}
    <div class="plot">
      <div class="axis" aria-hidden="true">
        {#each [max, max / 2, 0] as mark}<span>{chartValue(mark, unit)}</span>{/each}
      </div>
      <div class="graph">
        <svg aria-hidden="true" viewBox="0 0 1000 100" preserveAspectRatio="none">
          <defs>
            <linearGradient id={id + "-fade"} x1="0" y1="0" x2="0" y2="1">
              <stop stop-color="var(--line)" stop-opacity=".18" />
              <stop offset="100%" stop-color="var(--line)" stop-opacity=".015" />
            </linearGradient>
          </defs>
          <path d="M0 0H1000M0 50H1000M0 100H1000" class="grid" />
          {#each paths as path, i}
            {#each path.lines as run}
              {#if !i}<path d={run.fill} fill={"url(#" + id + "-fade)"} />{/if}
              <path d={run.line} class="line" class:second={i > 0} />
            {/each}
          {/each}
        </svg>
        {#each paths as path, i}
          {#each path.dots as dot}
            <i class:second={i > 0} style:left={dot.x / 10 + "%"} style:top={dot.y + "%"}></i>
          {/each}
        {/each}
        {#if cursor !== null}
          <div class="cross" aria-hidden="true" style:left={percent + "%"}>
            {#each series as item, i}
              {@const value = item.values[cursor]}
              {#if value != null}<i class:second={i > 0} style:top={100 - (value / max) * 100 + "%"}
                ></i>{/if}
            {/each}
            <div class="tip" class:flip={percent > 50}>
              {time} UTC
              {#each series as item, i}
                <strong class:second={i > 0}>
                  {series.length > 1 ? item.label : ""}
                  {item.values[cursor] == null ? "No data" : chartValue(item.values[cursor], unit)}
                </strong>
              {/each}
            </div>
          </div>
        {/if}
        <input
          type="range"
          min="0"
          max={window.count - 1}
          value={index}
          aria-label={title + " history"}
          aria-valuetext={time + " UTC, " + readings}
          onpointermove={point}
          onpointerdown={point}
          onpointerleave={(event) => {
            if (event.pointerType === "mouse") cursor = null;
          }}
          onfocus={() => (cursor = index)}
          oninput={(event) => (cursor = event.currentTarget.valueAsNumber)}
          onkeydown={(event) => {
            if (event.key === "Escape") event.currentTarget.blur();
          }}
          onblur={() => (cursor = null)}
        />
        <div class="times">
          {#each [0, Math.floor(window.count / 2), window.count - 1] as tick}
            <span>{bucketTime(window, tick)}</span>
          {/each}
        </div>
      </div>
    </div>
    <footer>
      {#each series as item, i}
        {@const values = stats[i]}
        <div class:second={i > 0}>
          {#if series.length > 1}<span>{item.label}</span>{/if}
          <span>Avg <b>{chartValue(values?.average, unit)}</b></span>
          <span>Peak <b>{chartValue(item.peak ?? values?.peak, unit)}</b></span>
        </div>
      {/each}
    </footer>
  {/if}
</article>

<style>
  article {
    min-width: 0;
    padding: 20px 22px 16px;
    border: 1px solid var(--border);
    background: var(--surface);
    border-radius: var(--radius-panel);
    box-shadow: var(--shadow-card);
    font-size: var(--text-xs);
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
    container-type: inline-size;
  }
  header,
  .current,
  .times,
  footer div,
  footer span {
    display: flex;
    align-items: baseline;
  }
  header,
  .times {
    justify-content: space-between;
    gap: 6px;
  }
  h3 {
    margin: 0;
    color: var(--text);
    font-size: 15px;
    font-weight: 580;
  }
  .current {
    margin: 6px 0 24px;
    color: var(--text);
    font-weight: 580;
    font-size: 24px;
    letter-spacing: -0.025em;
    flex-wrap: wrap;
    gap: 2px 8px;
  }
  .current.single {
    margin-bottom: 0;
  }
  .current :global(small) {
    color: var(--text-muted);
    font-size: var(--text-sm);
    font-weight: 450;
    letter-spacing: 0;
  }
  .current :global(span) {
    display: inline-flex;
    gap: 4px;
    align-items: center;
  }
  .current :global(svg) {
    color: var(--line);
  }
  .current :global(span + span svg) {
    color: var(--chart-secondary);
  }
  .plot {
    display: grid;
    grid-template-columns: 54px minmax(0, 1fr);
    gap: 10px;
    margin-bottom: 38px;
  }
  .axis {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    text-align: right;
    margin: -8px 0;
  }
  .graph {
    height: 116px;
    position: relative;
  }
  .axis,
  .times {
    font-size: 11px;
    line-height: 16px;
    color: var(--text-faint);
  }
  .times {
    margin-top: 7px;
  }
  svg,
  input {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  path {
    vector-effect: non-scaling-stroke;
  }
  .grid {
    fill: none;
    stroke: var(--border);
    stroke-dasharray: 3 3;
  }
  .line {
    stroke: var(--line);
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
    fill: none;
  }
  .second {
    --line: var(--chart-secondary);
    stroke-dasharray: 5 3;
  }
  input {
    position: absolute;
    inset: 0;
    opacity: 0;
    margin: 0;
    cursor: crosshair;
    touch-action: pan-y;
  }
  .graph:has(input:focus-visible) {
    outline: 2px solid var(--focus-ring);
    outline-offset: 4px;
  }
  .cross,
  i {
    position: absolute;
    pointer-events: none;
  }
  .cross {
    inset-block: 0;
    width: 1px;
    background: var(--border-strong);
  }
  i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--line);
    transform: translate(-50%, -50%);
  }
  .cross i {
    width: 8px;
    height: 8px;
    box-shadow: 0 0 0 2px var(--surface);
  }
  .tip {
    position: absolute;
    top: 6px;
    left: 8px;
    white-space: nowrap;
    padding: 6px 9px;
    background: var(--surface);
    box-shadow: var(--shadow-popover);
    border: 1px solid var(--border);
    border-radius: 8px;
    line-height: 1.5;
  }
  .tip.flip {
    left: auto;
    right: 8px;
  }
  .tip strong {
    display: block;
    color: var(--text);
    font-weight: 580;
  }
  footer {
    border-top: 1px solid var(--border);
    padding-top: 10px;
    display: grid;
    gap: 5px;
  }
  footer div {
    gap: 8px 18px;
    flex-wrap: wrap;
  }
  footer span {
    gap: 5px;
  }
  footer div span:nth-last-child(3) {
    min-width: 94px;
    align-items: center;
  }
  footer div span:nth-last-child(3)::before {
    content: "";
    width: 12px;
    border-top: 2px solid var(--line);
  }
  footer div.second span:nth-last-child(3)::before {
    border-top-style: dashed;
  }
  b {
    color: var(--text);
    font-weight: 550;
  }

  @container (max-width: 350px) {
    .plot {
      grid-template-columns: 46px minmax(0, 1fr);
      gap: 6px;
    }
    .current {
      font-size: 19px;
    }
    .tip {
      font-size: 10px;
      padding: 4px;
    }
    footer div {
      gap: 4px 10px;
      font-size: 11px;
    }
    footer div span:nth-last-child(3) {
      min-width: 70px;
    }
  }
  @media (max-width: 500px) {
    article {
      padding: 16px;
    }
  }
</style>
