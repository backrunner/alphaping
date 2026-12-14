import { readProtobufVarint, safeProtobufNumber, skipProtobufField } from "./protobuf.js";

export interface HostPressure {
  cpuStealPermille: number | null;
  cpuUserPermille: number | null;
  cpuSystemPermille: number | null;
  cpuIowaitPermille: number | null;
  cpuPressure10sPermille: number | null;
  cpuStealMedian5mPermille: number | null;
  balloonBytes: number | null;
  virtioBalloonAttached: boolean | null;
}

function optionalInteger(value: unknown, maximum = 1000): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > maximum) {
    throw new Error("invalid_host_pressure");
  }
  return value;
}

// Older Live and Web workers omit these keys during a rolling upgrade.
export function parseHostPressure(
  data: Partial<Record<keyof HostPressure, unknown>>,
): HostPressure {
  const attached = data.virtioBalloonAttached ?? null;
  if (attached !== null && typeof attached !== "boolean") throw new Error("invalid_host_pressure");
  return {
    cpuStealPermille: optionalInteger(data.cpuStealPermille),
    cpuUserPermille: optionalInteger(data.cpuUserPermille),
    cpuSystemPermille: optionalInteger(data.cpuSystemPermille),
    cpuIowaitPermille: optionalInteger(data.cpuIowaitPermille),
    cpuPressure10sPermille: optionalInteger(data.cpuPressure10sPermille),
    cpuStealMedian5mPermille: optionalInteger(data.cpuStealMedian5mPermille),
    balloonBytes: optionalInteger(data.balloonBytes, Number.MAX_SAFE_INTEGER),
    virtioBalloonAttached: attached,
  };
}

export interface RawMachineMetricSample extends HostPressure {
  observedAt: number;
  cpuPermille: number;
  memoryUsedBytes: number;
  memoryTotalBytes: number;
  storageUsedBytes: number;
  storageTotalBytes: number;
  networkRxBps: number;
  networkTxBps: number;
  networkRxTotal: number;
  networkTxTotal: number;
  load1mMilli: number | null;
  uptimeSeconds: number | null;
}

export function decodeMetricSample(bytes: Uint8Array): RawMachineMetricSample {
  const values: Array<number | null> = Array.from({ length: 20 }, (_, index) =>
    index < 10 ? 0 : null,
  );
  let offset = 0;
  while (offset < bytes.length) {
    const tag = readProtobufVarint(bytes, offset);
    offset = tag.next;
    const field = Number(tag.value >> 3n);
    const wireType = Number(tag.value & 0x07n);
    if (field >= 1 && field <= values.length) {
      if (wireType !== 0) throw new Error("invalid_machine_metric_wire_type");
      const decoded = readProtobufVarint(bytes, offset);
      values[field - 1] = safeProtobufNumber(decoded.value);
      offset = decoded.next;
    } else {
      offset = skipProtobufField(bytes, offset, wireType);
    }
  }
  const observedAt = values[0] ?? 0;
  const cpuPermille = values[1] ?? 0;
  const memoryUsedBytes = values[2] ?? 0;
  const memoryTotalBytes = values[3] ?? 0;
  const storageUsedBytes = values[4] ?? 0;
  const storageTotalBytes = values[5] ?? 0;
  if (
    observedAt <= 0 ||
    cpuPermille > 1_000 ||
    (memoryTotalBytes > 0 && memoryUsedBytes > memoryTotalBytes) ||
    (storageTotalBytes > 0 && storageUsedBytes > storageTotalBytes)
  ) {
    throw new Error("invalid_machine_metric_value");
  }
  return {
    observedAt,
    cpuPermille,
    memoryUsedBytes,
    memoryTotalBytes,
    storageUsedBytes,
    storageTotalBytes,
    networkRxBps: values[6] ?? 0,
    networkTxBps: values[7] ?? 0,
    networkRxTotal: values[8] ?? 0,
    networkTxTotal: values[9] ?? 0,
    load1mMilli: values[10] ?? null,
    uptimeSeconds: values[11] ?? null,
    ...parseHostPressure({
      cpuStealPermille: values[12],
      cpuUserPermille: values[13],
      cpuSystemPermille: values[14],
      cpuIowaitPermille: values[15],
      cpuPressure10sPermille: values[16],
      cpuStealMedian5mPermille: values[17],
      balloonBytes: values[18],
      virtioBalloonAttached: values[19] == null ? null : values[19] !== 0,
    }),
  };
}
