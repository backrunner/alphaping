import {
  LIVE_FRESHNESS_MS,
  MAX_LIVE_FRAME_BYTES,
  decryptAgentLiveFrame,
  decodeBase64Url,
  parseAgentLiveFrame,
  validDashboardClaims,
  LIVE_PROTOCOL,
  type DashboardClaims,
  type LiveViewerSnapshot,
  type DashboardScope,
} from "@alphaping/contracts";
import { DurableObject } from "cloudflare:workers";

interface BaseSocketAttachment {
  version: 1;
  subjectId: string;
  topics: readonly [string];
  expiresAt: number;
}

interface AgentSocketAttachment extends BaseSocketAttachment {
  role: "agent";
  projection: "internal";
  sessionId: string;
  noncePrefix: string;
  highestSequence: number | null;
}

interface ViewerSocketAttachment extends BaseSocketAttachment {
  role: "viewer";
  projection: "machine-summary";
}

type SocketAttachment = AgentSocketAttachment | ViewerSocketAttachment;

interface DashboardAttachment {
  role: "dashboard";
  claims: DashboardClaims;
  demandUntil: number;
}

function dashboard(socket: WebSocket, now: number): DashboardAttachment | null {
  const state = socket.deserializeAttachment() as DashboardAttachment | null;
  return state?.role === "dashboard" &&
    validDashboardClaims(state.claims, now) &&
    Number.isSafeInteger(state.demandUntil)
    ? state
    : null;
}

function dashboardFrame(
  index: number,
  profile: DashboardScope["profile"],
  snapshot: LiveViewerSnapshot,
) {
  const {
    observedAt,
    cpuPermille,
    memoryUsedBytes,
    memoryTotalBytes,
    storageUsedBytes,
    storageTotalBytes,
    networkRxBps,
    networkTxBps,
  } = snapshot;
  if (profile === "member") return JSON.stringify({ index, snapshot });
  if (profile === "summary") return JSON.stringify({ index, observedAt });
  return JSON.stringify({
    index,
    observedAt,
    cpuPermille,
    memoryUsedBytes,
    memoryTotalBytes,
    storageUsedBytes,
    storageTotalBytes,
    networkRxBps,
    networkTxBps,
  });
}

interface SessionSequenceState {
  committed: number | null;
  readonly pending: Set<number>;
}

const DEMAND_TTL_MS = 30_000;
const MAX_LIVE_SEQUENCE = 1_000_000;
const MAX_SEQUENCE_JUMP = 1_024;
const MAX_AGENT_CONNECTIONS_PER_SESSION = 2;
const MAX_VIEWER_CONNECTIONS_PER_TOPIC = 4;

export function liveConnectionAvailable(activeConnections: number, limit: number): boolean {
  return (
    Number.isSafeInteger(activeConnections) && activeConnections >= 0 && activeConnections < limit
  );
}

function attachment(socket: WebSocket): SocketAttachment | null {
  const value = socket.deserializeAttachment() as unknown;
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const data = value as Readonly<Record<string, unknown>>;
  if (
    data.version !== 1 ||
    (data.role !== "agent" && data.role !== "viewer") ||
    typeof data.subjectId !== "string" ||
    !Array.isArray(data.topics) ||
    data.topics.length !== 1 ||
    typeof data.topics[0] !== "string" ||
    typeof data.expiresAt !== "number"
  ) {
    return null;
  }
  const topic = data.topics[0];
  if (typeof topic !== "string" || !Number.isSafeInteger(data.expiresAt)) return null;
  if (
    data.role === "agent" &&
    data.projection === "internal" &&
    typeof data.sessionId === "string" &&
    typeof data.noncePrefix === "string"
  ) {
    if (
      data.highestSequence !== undefined &&
      data.highestSequence !== null &&
      (typeof data.highestSequence !== "number" ||
        !Number.isSafeInteger(data.highestSequence) ||
        data.highestSequence < 1 ||
        data.highestSequence > MAX_LIVE_SEQUENCE)
    ) {
      return null;
    }
    return {
      version: 1,
      role: "agent",
      subjectId: data.subjectId,
      topics: [topic],
      projection: "internal",
      expiresAt: data.expiresAt,
      sessionId: data.sessionId,
      noncePrefix: data.noncePrefix,
      highestSequence: typeof data.highestSequence === "number" ? data.highestSequence : null,
    };
  }
  if (data.role === "viewer" && data.projection === "machine-summary") {
    return {
      version: 1,
      role: "viewer",
      subjectId: data.subjectId,
      topics: [topic],
      projection: "machine-summary",
      expiresAt: data.expiresAt,
    };
  }
  return null;
}

function topicMachinePk(topic: string): number | null {
  const match = /^machine:([1-9][0-9]{0,19})$/.exec(topic);
  if (!match?.[1]) return null;
  const value = Number(match[1]);
  return Number.isSafeInteger(value) ? value : null;
}

export class LiveHub extends DurableObject<Env> {
  // Loss on hibernation just causes an extra demand signal, never a missed one.
  private readonly lastRenewal = new Map<string, number>();
  private readonly sequenceStates = new Map<string, SessionSequenceState>();

  private activeConnections(tag: string, role: SocketAttachment["role"], now: number): number {
    let active = 0;
    for (const socket of this.ctx.getWebSockets(tag)) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      const current = attachment(socket);
      if (!current || current.expiresAt <= now) {
        socket.close(1008, "Ticket expired");
        continue;
      }
      if (current.role === role) active += 1;
    }
    return active;
  }

  private hasViewer(topic: string, excluded?: WebSocket): boolean {
    const now = Date.now();
    const machinePk = topicMachinePk(topic);
    if (
      this.ctx.getWebSockets("dashboard").some((socket) => {
        if (socket === excluded || socket.readyState !== WebSocket.OPEN) return false;
        const viewer = dashboard(socket, now);
        return (
          viewer &&
          viewer.demandUntil > now &&
          viewer.claims.scopes.some((s) => s.machinePk === machinePk)
        );
      })
    )
      return true;
    return this.ctx.getWebSockets(`topic:${topic}`).some((socket) => {
      if (socket === excluded || socket.readyState !== WebSocket.OPEN) return false;
      const current = attachment(socket);
      return current?.role === "viewer" && current.expiresAt > now;
    });
  }

  private renewDashboard(claims: DashboardClaims, now: number) {
    for (const scope of claims.scopes) {
      const topic = "machine:" + scope.machinePk;
      if (now - (this.lastRenewal.get(topic) ?? 0) < 10_000) continue;
      this.sendDemand(topic, undefined, true);
    }
  }

  private sendDemand(topic: string, excludedViewer?: WebSocket, knownActive = false): void {
    const active = knownActive || this.hasViewer(topic, excludedViewer);
    if (!active) this.lastRenewal.delete(topic);
    const now = Date.now();
    for (const socket of this.ctx.getWebSockets(`topic:${topic}`)) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      const current = attachment(socket);
      if (current?.role !== "agent" || current.expiresAt <= now) continue;
      try {
        if (active) {
          if (this.lastRenewal.size >= 2048) this.lastRenewal.clear();
          this.lastRenewal.set(topic, now);
        }
        socket.send(
          JSON.stringify({
            type: "demand",
            topic,
            sessionId: current.sessionId,
            active,
            expiresAt: now + DEMAND_TTL_MS,
          }),
        );
      } catch {
        socket.close(1011, "Demand delivery failed");
      }
    }
  }

  private acceptDashboard(request: Request): Response {
    const now = Date.now();
    const claims: unknown = JSON.parse(request.headers.get("x-alphaping-dashboard") ?? "null");
    if (!validDashboardClaims(claims, now)) return new Response("Unauthorized", { status: 401 });
    const tag =
      claims.subjectId === null ? "public-dashboard" : "member-dashboard:" + claims.subjectId;
    let connections = 0;
    for (const socket of this.ctx.getWebSockets(tag)) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      const current = dashboard(socket, now);
      if (!current || current.demandUntil <= now) socket.close(1008, "Viewer expired");
      else connections++;
    }
    if (connections >= (claims.subjectId === null ? 128 : MAX_VIEWER_CONNECTIONS_PER_TOPIC))
      return new Response("Connection limit reached", { status: 429 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], ["dashboard", tag]);
    pair[1].serializeAttachment({
      role: "dashboard",
      claims,
      demandUntil: now + DEMAND_TTL_MS,
    } satisfies DashboardAttachment);
    for (const scope of claims.scopes)
      this.sendDemand("machine:" + scope.machinePk, undefined, true);
    return new Response(null, {
      status: 101,
      webSocket: pair[0],
      headers: { "sec-websocket-protocol": LIVE_PROTOCOL },
    });
  }

  private broadcastDashboard(machinePk: number, snapshot: LiveViewerSnapshot) {
    const now = Date.now();
    for (const socket of this.ctx.getWebSockets("dashboard")) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      const current = dashboard(socket, now);
      if (!current || current.demandUntil <= now) {
        socket.close(1008, "Viewer expired");
        continue;
      }
      const index = current.claims.scopes.findIndex((s) => s.machinePk === machinePk);
      const scope = current.claims.scopes[index];
      if (!scope) continue;
      try {
        socket.send(dashboardFrame(index, scope.profile, snapshot));
      } catch {
        socket.close(1011, "Snapshot delivery failed");
      }
    }
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Upgrade required", { status: 426 });
    }
    if (new URL(request.url).pathname === "/v1/dashboard") return this.acceptDashboard(request);
    const role = request.headers.get("x-alphaping-role");
    const subjectId = request.headers.get("x-alphaping-subject");
    const projection = request.headers.get("x-alphaping-projection");
    const protocol = request.headers.get("x-alphaping-protocol");
    const expiresAt = Number(request.headers.get("x-alphaping-expires"));
    let topics: unknown;
    try {
      topics = JSON.parse(request.headers.get("x-alphaping-topics") ?? "null") as unknown;
    } catch {
      return new Response("Unauthorized", { status: 401 });
    }
    if (
      (role !== "agent" && role !== "viewer") ||
      !subjectId ||
      subjectId.length > 128 ||
      !Number.isSafeInteger(expiresAt) ||
      expiresAt <= Date.now() ||
      !Array.isArray(topics) ||
      topics.length !== 1 ||
      typeof topics[0] !== "string" ||
      topicMachinePk(topics[0]) === null ||
      protocol !== "alphaping.v1"
    ) {
      return new Response("Unauthorized", { status: 401 });
    }

    let socketAttachment: SocketAttachment;
    if (role === "agent") {
      const sessionId = request.headers.get("x-alphaping-session");
      const noncePrefix = request.headers.get("x-alphaping-nonce-prefix");
      if (
        projection !== "internal" ||
        !sessionId ||
        decodeBase64Url(sessionId, 16).byteLength !== 16 ||
        !noncePrefix ||
        decodeBase64Url(noncePrefix, 4).byteLength !== 4
      ) {
        return new Response("Unauthorized", { status: 401 });
      }
      socketAttachment = {
        version: 1,
        role,
        subjectId,
        topics: [topics[0]],
        projection: "internal",
        expiresAt,
        sessionId,
        noncePrefix,
        highestSequence: null,
      };
    } else {
      if (projection !== "machine-summary") return new Response("Unauthorized", { status: 401 });
      socketAttachment = {
        version: 1,
        role,
        subjectId,
        topics: [topics[0]],
        projection: "machine-summary",
        expiresAt,
      };
    }

    const connectionTag =
      socketAttachment.role === "agent"
        ? `session:${socketAttachment.sessionId}`
        : `viewer:${socketAttachment.subjectId}:${socketAttachment.topics[0]}`;
    const connectionLimit =
      socketAttachment.role === "agent"
        ? MAX_AGENT_CONNECTIONS_PER_SESSION
        : MAX_VIEWER_CONNECTIONS_PER_TOPIC;
    if (
      !liveConnectionAvailable(
        this.activeConnections(connectionTag, socketAttachment.role, Date.now()),
        connectionLimit,
      )
    ) {
      return new Response("Connection limit reached", {
        status: 429,
        headers: { "retry-after": "5" },
      });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    const tags = [role, `topic:${topics[0]}`];
    tags.push(connectionTag);
    this.ctx.acceptWebSocket(server, tags);
    server.serializeAttachment(socketAttachment);
    this.sendDemand(topics[0]);
    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: { "sec-websocket-protocol": protocol },
    });
  }

  override async webSocketMessage(socket: WebSocket, message: ArrayBuffer | string): Promise<void> {
    const now = Date.now();
    const batch = dashboard(socket, now);
    if (batch) {
      if (
        message !== '{"type":"demand_refresh"}' ||
        batch.demandUntil <= now ||
        batch.demandUntil > now + DEMAND_TTL_MS - 5000
      ) {
        socket.close(1008, "Invalid renewal");
        return;
      }
      socket.serializeAttachment({ ...batch, demandUntil: now + DEMAND_TTL_MS });
      this.renewDashboard(batch.claims, now);
      socket.send('{"type":"renewed"}');
      return;
    }
    const current = attachment(socket);
    if (!current || current.expiresAt <= now) {
      socket.close(1008, "Ticket expired");
      return;
    }
    if (current.role === "viewer") {
      if (typeof message !== "string" || message.length > 128) {
        socket.close(1003, "Unsupported viewer message");
        return;
      }
      let refresh: unknown;
      try {
        refresh = JSON.parse(message) as unknown;
      } catch {
        socket.close(1003, "Unsupported viewer message");
        return;
      }
      if (
        typeof refresh !== "object" ||
        refresh === null ||
        Array.isArray(refresh) ||
        (refresh as Readonly<Record<string, unknown>>).type !== "demand_refresh"
      ) {
        socket.close(1003, "Unsupported viewer message");
        return;
      }
      this.sendDemand(current.topics[0]);
      return;
    }
    if (typeof message === "string") {
      socket.close(1003, "Binary live frames required");
      return;
    }
    if (message.byteLength > MAX_LIVE_FRAME_BYTES) {
      socket.close(1009, "Frame too large");
      return;
    }
    if (!this.hasViewer(current.topics[0])) return;

    try {
      const frame = parseAgentLiveFrame(message);
      const machinePk = topicMachinePk(current.topics[0]);
      if (
        machinePk === null ||
        frame.sequence <= 0 ||
        frame.sequence > MAX_LIVE_SEQUENCE ||
        frame.observedAt < now - LIVE_FRESHNESS_MS ||
        frame.observedAt > now + 5_000
      ) {
        throw new Error("invalid_live_frame_bounds");
      }
      const sessionSockets = new Set([
        socket,
        ...this.ctx.getWebSockets(`session:${current.sessionId}`),
      ]);
      let committed = current.highestSequence;
      for (const sessionSocket of sessionSockets) {
        const sessionAttachment = attachment(sessionSocket);
        if (
          sessionAttachment?.role === "agent" &&
          sessionAttachment.sessionId === current.sessionId &&
          sessionAttachment.highestSequence !== null
        ) {
          committed = Math.max(committed ?? 0, sessionAttachment.highestSequence);
        }
      }

      let sequenceState = this.sequenceStates.get(current.sessionId);
      if (!sequenceState) {
        sequenceState = { committed, pending: new Set() };
        this.sequenceStates.set(current.sessionId, sequenceState);
      } else if (committed !== null) {
        sequenceState.committed = Math.max(sequenceState.committed ?? 0, committed);
      }
      let highest = sequenceState.committed;
      for (const pending of sequenceState.pending) highest = Math.max(highest ?? 0, pending);
      if (
        highest !== null &&
        (frame.sequence <= highest || frame.sequence > highest + MAX_SEQUENCE_JUMP)
      ) {
        throw new Error("live_frame_replay");
      }

      sequenceState.pending.add(frame.sequence);
      let snapshot: Awaited<ReturnType<typeof decryptAgentLiveFrame>>;
      try {
        snapshot = await decryptAgentLiveFrame(frame, this.env.LIVE_TICKET_SECRET, {
          sessionId: current.sessionId,
          noncePrefix: current.noncePrefix,
          machinePk,
        });
      } catch (error) {
        sequenceState.pending.delete(frame.sequence);
        throw error;
      }

      sequenceState.pending.delete(frame.sequence);
      sequenceState.committed = Math.max(sequenceState.committed ?? 0, frame.sequence);
      for (const sessionSocket of sessionSockets) {
        const sessionAttachment = attachment(sessionSocket);
        if (
          sessionAttachment?.role === "agent" &&
          sessionAttachment.sessionId === current.sessionId &&
          (sessionAttachment.highestSequence ?? 0) < sequenceState.committed
        ) {
          sessionSocket.serializeAttachment({
            ...sessionAttachment,
            highestSequence: sequenceState.committed,
          });
        }
      }
      this.broadcastDashboard(machinePk, snapshot);
      const projection = JSON.stringify(snapshot);
      for (const viewer of this.ctx.getWebSockets(`topic:${current.topics[0]}`)) {
        if (viewer.readyState !== WebSocket.OPEN) continue;
        const viewerAttachment = attachment(viewer);
        if (
          viewerAttachment?.role === "viewer" &&
          viewerAttachment.expiresAt > now &&
          viewerAttachment.projection === "machine-summary"
        ) {
          try {
            viewer.send(projection);
          } catch {
            viewer.close(1011, "Snapshot delivery failed");
          }
        }
      }
    } catch {
      socket.close(1008, "Invalid live frame");
    }
  }

  override webSocketClose(socket: WebSocket, code: number, reason: string): void {
    try {
      // Hibernatable sockets require an explicit reply to a peer's close frame.
      if (code !== 1006 && socket.readyState !== WebSocket.CLOSED) {
        if (code >= 1000 && code < 5000 && ![1004, 1005, 1015].includes(code)) {
          socket.close(code, reason);
        } else {
          socket.close();
        }
      }
    } finally {
      this.releaseSocket(socket);
    }
  }

  private releaseSocket(socket: WebSocket): void {
    const batch = dashboard(socket, Date.now());
    if (batch) {
      for (const scope of batch.claims.scopes)
        this.sendDemand("machine:" + scope.machinePk, socket);
      return;
    }
    const current = attachment(socket);
    if (current?.role === "viewer") this.sendDemand(current.topics[0], socket);
    if (
      current?.role === "agent" &&
      !this.ctx
        .getWebSockets(`session:${current.sessionId}`)
        .some(
          (candidate) =>
            candidate !== socket &&
            candidate.readyState === WebSocket.OPEN &&
            attachment(candidate)?.role === "agent",
        ) &&
      (this.sequenceStates.get(current.sessionId)?.pending.size ?? 0) === 0
    ) {
      this.sequenceStates.delete(current.sessionId);
    }
  }

  override webSocketError(socket: WebSocket): void {
    this.releaseSocket(socket);
  }
}
