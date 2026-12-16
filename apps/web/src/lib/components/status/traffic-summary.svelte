<script lang="ts">
  import { chartValue, type ChartSeries, type statistics } from "#lib/public-chart.ts";

  let {
    range,
    series,
    stats,
    intervals,
  }: {
    range: string;
    series: readonly ChartSeries[];
    stats: ReturnType<typeof statistics>[];
    intervals: number;
  } = $props();

  // Each published bucket contains both byte counts. Never integrate the live rates.
  const covered = $derived(Math.min(...stats.map((item) => item?.count ?? 0)));
  const total = $derived(stats.reduce((sum, item) => sum + (item?.total ?? 0), 0));
</script>

<table>
  <caption>
    <div>
      <span>
        Total traffic · {range} <strong>{chartValue(total, "bytes")}</strong>
      </span>
      {#if covered < intervals}
        <span>{covered} of {intervals} intervals</span>
      {/if}
    </div>
  </caption>
  <thead>
    <tr>
      <th scope="col">Direction</th>
      <th scope="col">Total</th>
      <th scope="col">Avg</th>
      <th scope="col">Peak</th>
    </tr>
  </thead>
  <tbody>
    {#each series as item, i}
      {@const values = stats[i]}
      <tr>
        <th scope="row"><span>{item.label}</span></th>
        <td>{chartValue(values?.total, "bytes")}</td>
        <td>{chartValue(values?.average, "bytes")}</td>
        <td>{chartValue(values?.peak, "bytes")}</td>
      </tr>
    {/each}
  </tbody>
</table>

<style>
  table {
    width: 100%;
    border-spacing: 0;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  caption {
    border-top: 1px solid var(--border);
    padding: 10px 0 6px;
    text-align: left;
  }
  div,
  span {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  div {
    flex-wrap: wrap;
    justify-content: space-between;
  }
  strong {
    font-size: 14px;
    color: var(--text);
    font-weight: 600;
  }
  th,
  td {
    padding: 2px 0 2px 5px;
    vertical-align: middle;
    font-weight: 450;
  }
  th:first-child {
    text-align: left;
    padding-left: 0;
  }
  td {
    color: var(--text);
    font-weight: 550;
  }
  th span::before {
    content: "";
    width: 12px;
    border-top: 2px solid var(--line);
  }
  tr + tr th span::before {
    border-top: 2px dashed var(--chart-secondary);
  }
  @container (max-width: 350px) {
    table {
      font-size: 11px;
    }
    th span::before {
      width: 9px;
    }
  }
</style>
