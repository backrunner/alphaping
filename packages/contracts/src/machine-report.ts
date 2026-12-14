import { decodeMetricSample, type RawMachineMetricSample } from "./metric-sample.js";
import { readProtobufVarint, safeProtobufNumber, skipProtobufField } from "./protobuf.js";

const MAX_COMPRESSED_BYTES = 64 * 1024;
const MAX_DECOMPRESSED_BYTES = 256 * 1024;

async function inflateZlib(value: ArrayBuffer): Promise<Uint8Array> {
  if (value.byteLength === 0 || value.byteLength > MAX_COMPRESSED_BYTES) {
    throw new Error("invalid_machine_report_size");
  }
  const reader = new Blob([value])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"))
    .getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      total += next.value.byteLength;
      if (total > MAX_DECOMPRESSED_BYTES) {
        await reader.cancel("machine_report_too_large");
        throw new Error("machine_report_too_large");
      }
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  const decoded = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    decoded.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return decoded;
}

export async function decodeCompressedMachineSamples(
  value: ArrayBuffer,
): Promise<readonly RawMachineMetricSample[]> {
  const bytes = await inflateZlib(value);
  const samples: RawMachineMetricSample[] = [];
  let offset = 0;
  while (offset < bytes.length) {
    const tag = readProtobufVarint(bytes, offset);
    offset = tag.next;
    const field = Number(tag.value >> 3n);
    const wireType = Number(tag.value & 0x07n);
    if (field === 5) {
      if (wireType !== 2) throw new Error("invalid_machine_report_wire_type");
      const length = readProtobufVarint(bytes, offset);
      const end = length.next + safeProtobufNumber(length.value);
      if (end > bytes.length) throw new Error("invalid_machine_report_field");
      samples.push(decodeMetricSample(bytes.subarray(length.next, end)));
      if (samples.length > 60) throw new Error("machine_report_sample_limit");
      offset = end;
    } else {
      offset = skipProtobufField(bytes, offset, wireType);
    }
  }
  if (samples.length === 0) throw new Error("machine_report_samples_missing");
  return samples;
}
