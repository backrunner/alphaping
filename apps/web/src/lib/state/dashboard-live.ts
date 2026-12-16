import {
  LIVE_PROTOCOL,
  LIVE_TICKET_PROTOCOL_PREFIX,
  LIVE_FRESHNESS_MS,
  parseLiveViewerMessage,
  type LiveViewerSnapshot,
} from "@alphaping/contracts";
import type { DashboardMachine, DashboardSnapshot, PublicStatusMachine } from "@alphaping/db";
import { createRequestScope } from "./request-scope.js";
import { liveReconnectCeiling, mergeMachineLiveSnapshot } from "./machine-live.js";

export type Audience = "public" | "member";
type PublicReading = Pick<PublicStatusMachine, "observedAt"> &
  Partial<
    Pick<
      PublicStatusMachine,
      | "cpuPermille"
      | "memoryUsedBytes"
      | "memoryTotalBytes"
      | "storageUsedBytes"
      | "storageTotalBytes"
      | "networkRxBps"
      | "networkTxBps"
    >
  >;
export type Reading =
  { audience: "public"; value: PublicReading } | { audience: "member"; value: LiveViewerSnapshot };

function metric(n: unknown): number {
  if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0) throw new Error("invalid_metric");
  return n;
}

export function dashboardReading(
  raw: string,
  ids: readonly string[],
  audience: Audience,
  now = Date.now(),
) {
  if (raw.length > 4096) throw new Error("invalid_live_message");
  const message: unknown = JSON.parse(raw);
  if (!message || typeof message !== "object" || Array.isArray(message))
    throw new Error("invalid_live_message");
  const data = message as Record<string, unknown>;
  const id = ids[metric(data.index)];
  if (!id) throw new Error("invalid_machine");
  let reading: Reading;
  if (audience === "member") {
    reading = { audience, value: parseLiveViewerMessage(JSON.stringify(data.snapshot)) };
  } else {
    const value: PublicReading = { observedAt: metric(data.observedAt) };
    if ("cpuPermille" in data) {
      value.cpuPermille = metric(data.cpuPermille);
      if (value.cpuPermille > 1000) throw new Error("invalid_cpu");
      value.memoryUsedBytes = metric(data.memoryUsedBytes);
      value.memoryTotalBytes = metric(data.memoryTotalBytes);
      value.storageUsedBytes = metric(data.storageUsedBytes);
      value.storageTotalBytes = metric(data.storageTotalBytes);
      value.networkRxBps = metric(data.networkRxBps);
      value.networkTxBps = metric(data.networkTxBps);
    }
    reading = { audience, value };
  }
  const observed = reading.value.observedAt;
  if (!observed || observed < now - LIVE_FRESHNESS_MS || observed > now + 5000)
    throw new Error("stale_frame");
  return { id, reading };
}

export function memberMachine(machine: DashboardMachine, reading?: Reading) {
  if (reading?.audience !== "member") return machine;
  const updated = mergeMachineLiveSnapshot(machine, reading.value);
  // Lifecycle, maintenance, and alert counts come from durable reports only.
  return updated === machine ? machine : { ...updated, state: machine.state };
}

export function publicMachine(machine: PublicStatusMachine, reading?: Reading) {
  if (
    reading?.audience !== "public" ||
    (reading.value.observedAt ?? 0) <= (machine.observedAt ?? 0)
  )
    return machine;
  // A durable policy downgrade must immediately supersede the previous ticket.
  return machine.cpuPermille === null
    ? { ...machine, observedAt: reading.value.observedAt }
    : { ...machine, ...reading.value };
}

export function dashboardSummary(
  data: DashboardSnapshot,
  read: (id: string) => Reading | undefined,
) {
  const summary = { ...data.summary };
  for (const before of data.machines) {
    const after = memberMachine(before, read(before.id));
    for (const key of ["networkRxBps", "networkTxBps", "networkRxTotal", "networkTxTotal"] as const)
      summary[key] += after[key] - before[key];
  }
  return summary;
}

interface Ticket {
  url: string;
  ticket: string;
  expiresAt: number;
}
function parseTicket(data: unknown): Ticket {
  if (
    !data ||
    typeof data !== "object" ||
    !("url" in data) ||
    typeof data.url !== "string" ||
    !("ticket" in data) ||
    typeof data.ticket !== "string" ||
    data.ticket.length > 4096 ||
    !/^[\w-]+\.[\w-]+$/.test(data.ticket) ||
    !("expiresAt" in data) ||
    typeof data.expiresAt !== "number" ||
    !Number.isSafeInteger(data.expiresAt) ||
    data.expiresAt < Date.now() + 10_000
  )
    throw new Error("invalid_ticket");
  const url = new URL(data.url);
  if (
    url.protocol !== "wss:" ||
    url.username ||
    url.password ||
    url.pathname !== "/v1/dashboard" ||
    url.search ||
    url.hash
  )
    throw new Error("invalid_url");
  return { url: url.href, ticket: data.ticket, expiresAt: data.expiresAt };
}

// One subscription per page target. Dispose on page hide, navigation or a scope change.
export function watchDashboard(
  endpoint: string,
  ids: readonly string[],
  audience: Audience,
  onFrame: (id: string, reading: Reading) => void,
  target: "visible" | "detail" = "visible",
) {
  let disposed = false;
  let socket: WebSocket | undefined;
  let request: ReturnType<typeof createRequestScope> | undefined;
  let cached: Ticket | undefined;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;

  function disconnect() {
    clearTimeout(timer);
    clearTimeout(watchdog);
    clearInterval(heartbeat);
    request?.cancel();
    request = undefined;
    const old = socket;
    socket = undefined;
    old?.close();
  }
  function retry() {
    disconnect();
    const ceiling = liveReconnectCeiling(Math.min(9, attempt++ + 2));
    if (!disposed) timer = setTimeout(() => void connect(), ceiling * (0.5 + Math.random() / 2));
  }
  function guard(ms: number) {
    clearTimeout(watchdog);
    watchdog = setTimeout(retry, ms);
  }
  async function connect() {
    if (disposed || document.visibilityState !== "visible" || !navigator.onLine) return;
    try {
      if (!cached || cached.expiresAt < Date.now() + 10_000) {
        const scope = createRequestScope();
        request = scope;
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(ids),
          cache: "no-store",
          signal: scope.signal,
        });
        if (response.status === 404 || response.status === 429) attempt = 5;
        if (!response.ok) throw new Error("ticket_failed");
        const body: unknown = await response.json();
        scope.signal.throwIfAborted();
        scope.dispose();
        request = undefined;
        if (body && typeof body === "object" && "available" in body && body.available === false)
          attempt = 7;
        cached = parseTicket(body);
      }
      if (disposed || document.visibilityState !== "visible" || !navigator.onLine) return;
      const ws = new WebSocket(cached.url, [
        LIVE_PROTOCOL,
        LIVE_TICKET_PROTOCOL_PREFIX + cached.ticket,
      ]);
      socket = ws;
      guard(12_000);
      timer = setTimeout(
        () => {
          disconnect();
          cached = undefined;
          void connect();
        },
        Math.max(0, cached.expiresAt - Date.now() - 8000),
      );
      ws.onopen = () => {
        if (socket !== ws) return;
        guard(26_000);
        heartbeat = setInterval(() => {
          if (
            socket !== ws ||
            ws.readyState !== WebSocket.OPEN ||
            document.visibilityState !== "visible"
          )
            return;
          ws.send('{"type":"demand_refresh"}');
        }, 15_000);
      };
      ws.onmessage = (event: MessageEvent<unknown>) => {
        if (
          socket !== ws ||
          typeof event.data !== "string" ||
          document.visibilityState !== "visible"
        )
          return;
        if (event.data === '{"type":"renewed"}') {
          attempt = 0;
          guard(26_000);
          return;
        }
        try {
          const { id, reading } = dashboardReading(event.data, ids, audience);
          onFrame(id, reading);
        } catch {
          retry();
        }
      };
      ws.onclose = (event) => {
        if (socket === ws) {
          if (event.code === 1008) cached = undefined;
          retry();
        }
      };
    } catch {
      if (!disposed) retry();
    }
  }
  // Debounce scrolling, but request the selected machine as soon as its page mounts.
  if (target === "detail") void connect();
  else timer = setTimeout(() => void connect(), 350);
  return () => {
    disposed = true;
    disconnect();
  };
}
