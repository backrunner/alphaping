// Private projection for authorized machine lists, detail and fallback only.
export const MACHINE_LATEST_COLUMNS = `machine_pk, observed_at, received_at, state, cpu_permille,
  memory_used_bytes, memory_total_bytes, storage_used_bytes, storage_total_bytes,
  network_rx_bps, network_tx_bps, network_rx_total, network_tx_total, load_1m_milli, uptime_seconds,
  cpu_steal_permille, cpu_user_permille, cpu_system_permille, cpu_iowait_permille,
  cpu_pressure_10s_permille, cpu_steal_median_5m_permille, balloon_bytes, virtio_balloon_attached`;

export interface MachineLatestRow {
  machine_pk: number;
  observed_at: number;
  received_at: number;
  state: string;
  cpu_permille: number;
  memory_used_bytes: number;
  memory_total_bytes: number;
  storage_used_bytes: number;
  storage_total_bytes: number;
  network_rx_bps: number;
  network_tx_bps: number;
  network_rx_total: number;
  network_tx_total: number;
  load_1m_milli: number | null;
  uptime_seconds: number | null;
  cpu_steal_permille: number | null;
  cpu_user_permille: number | null;
  cpu_system_permille: number | null;
  cpu_iowait_permille: number | null;
  cpu_pressure_10s_permille: number | null;
  cpu_steal_median_5m_permille: number | null;
  balloon_bytes: number | null;
  virtio_balloon_attached: number | null;
}

export function projectMachineMetrics(latest: MachineLatestRow | undefined) {
  return {
    observedAt: latest?.observed_at ?? null,
    cpuPermille: latest?.cpu_permille ?? 0,
    memoryUsedBytes: latest?.memory_used_bytes ?? 0,
    memoryTotalBytes: latest?.memory_total_bytes ?? 0,
    storageUsedBytes: latest?.storage_used_bytes ?? 0,
    storageTotalBytes: latest?.storage_total_bytes ?? 0,
    networkRxBps: latest?.network_rx_bps ?? 0,
    networkTxBps: latest?.network_tx_bps ?? 0,
    networkRxTotal: latest?.network_rx_total ?? 0,
    networkTxTotal: latest?.network_tx_total ?? 0,
    load1mMilli: latest?.load_1m_milli ?? null,
    uptimeSeconds: latest?.uptime_seconds ?? null,
    cpuStealPermille: latest?.cpu_steal_permille ?? null,
    cpuUserPermille: latest?.cpu_user_permille ?? null,
    cpuSystemPermille: latest?.cpu_system_permille ?? null,
    cpuIowaitPermille: latest?.cpu_iowait_permille ?? null,
    cpuPressure10sPermille: latest?.cpu_pressure_10s_permille ?? null,
    cpuStealMedian5mPermille: latest?.cpu_steal_median_5m_permille ?? null,
    balloonBytes: latest?.balloon_bytes ?? null,
    virtioBalloonAttached:
      latest?.virtio_balloon_attached == null ? null : latest.virtio_balloon_attached === 1,
  };
}
