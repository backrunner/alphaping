import { forwardTerminationSignals, stopProcessTree } from "./lib/stop-process-tree.mjs";
import { spawn, spawnSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const root = resolve(import.meta.dirname, "..");
const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const arguments_ = process.argv.slice(2);
const skipBuild = arguments_.includes("--skip-build");
if (arguments_.some((argument) => argument !== "--skip-build")) {
  throw new Error("Usage: test-ingest-e2e.mjs [--skip-build]");
}

function run(command, args, label, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: options.quiet ? "utf8" : undefined,
    env: { ...process.env, CI: "true" },
    maxBuffer: 16 * 1024 * 1024,
    stdio: options.quiet ? ["ignore", "pipe", "pipe"] : "inherit",
  });
  if (result.error) throw new Error(`${label} could not start`, { cause: result.error });
  if (result.status !== 0) {
    throw new Error(`${label} failed${options.quiet ? `: ${result.stderr?.trim() ?? ""}` : ""}`);
  }
  return result;
}

async function unusedPort() {
  const server = createServer();
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("cannot allocate ingest E2E port");
  await new Promise((resolveClose, reject) =>
    server.close((error) => (error ? reject(error) : resolveClose())),
  );
  return address.port;
}

async function waitForServer(origin, processOutput) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (processOutput.exited) {
      throw new Error(`Ingest Worker exited before startup\n${processOutput.text}`);
    }
    try {
      const response = await fetch(`${origin}/healthz`, {
        signal: AbortSignal.timeout(Math.max(1, Math.min(3_000, deadline - Date.now()))),
      });
      await response.body?.cancel();
      if (response.ok) return;
    } catch {}
    await delay(200);
  }
  throw new Error(`Ingest Worker did not start within 30 seconds\n${processOutput.text}`);
}

function jsonPayload(output) {
  const trimmed = output.trim();
  const jsonStart = trimmed.lastIndexOf("\n[");
  return JSON.parse(jsonStart === -1 ? trimmed : trimmed.slice(jsonStart + 1));
}

const temporary = mkdtempSync(join(tmpdir(), "alphaping-ingest-e2e-"));
const persistTo = join(temporary, "state");
const pepperHex = "11".repeat(32);
const wrappingKeyHex = "22".repeat(32);
function enrollmentToken(fill) {
  const value = Buffer.alloc(32, fill).toString("base64url");
  const digest = createHmac("sha256", Buffer.from(pepperHex, "hex")).update(value).digest("hex");
  return { value, digest };
}
const token = enrollmentToken(0x2a);
const expiredToken = enrollmentToken(0x2b);
const revokedToken = enrollmentToken(0x2c);
const userId = "018f5f7e-7d28-7e12-a521-000000000001";
const workspaceId = "018f5f7e-7d28-7e12-a521-000000000002";
const machineId = "018f5f7e-7d28-7e12-a521-000000000003";
const victimWorkspaceId = "018f5f7e-7d28-7e12-a521-000000000008";
const victimMachineId = "018f5f7e-7d28-7e12-a521-000000000009";
const enrollmentId = "018f5f7e-7d28-7e12-a521-000000000004";
const expiredEnrollmentId = "018f5f7e-7d28-7e12-a521-000000000005";
const revokedEnrollmentId = "018f5f7e-7d28-7e12-a521-000000000006";
const commandId = "018f5f7e-7d28-7e12-a521-000000000007";
const malformedServiceId = "018f5f7e-7d28-7e12-a521-000000000010";
const malformedCheckId = "018f5f7e-7d28-7e12-a521-000000000011";
const malformedCommandId = "018f5f7e-7d28-7e12-a521-000000000012";
let child = null;

try {
  if (!skipBuild) {
    run(pnpm, ["--filter", "@alphaping/worker-ingest", "build"], "Ingest Worker build");
  }
  for (const binding of ["CONTROL_DB", "TELEMETRY_DB"]) {
    run(
      pnpm,
      [
        "exec",
        "wrangler",
        "d1",
        "migrations",
        "apply",
        binding,
        "--local",
        "--config",
        resolve(root, "packages/db/wrangler.db.template.toml"),
        "--persist-to",
        persistTo,
      ],
      `${binding} migrations`,
      { quiet: true },
    );
  }

  const config = join(temporary, "wrangler.ingest.e2e.jsonc");
  const envFile = join(temporary, ".dev.vars");
  writeFileSync(
    config,
    `${JSON.stringify(
      {
        name: "alphaping-ingest-e2e",
        main: resolve(root, "workers/ingest/build/worker/shim.mjs"),
        compatibility_date: "2026-07-17",
        vars: { LIVE_ORIGIN: "wss://live.example.test" },
        ratelimits: [
          {
            name: "ENROLLMENT_RATE_LIMITER",
            namespace_id: "19001",
            simple: { limit: 1_000, period: 60 },
          },
          {
            name: "REPORT_EDGE_RATE_LIMITER",
            namespace_id: "19002",
            simple: { limit: 10_000, period: 60 },
          },
          {
            name: "REPORT_AGENT_RATE_LIMITER",
            namespace_id: "19003",
            simple: { limit: 10_000, period: 60 },
          },
          {
            name: "REPORT_WORKSPACE_RATE_LIMITER",
            namespace_id: "19004",
            simple: { limit: 10_000, period: 60 },
          },
          {
            name: "AEAD_FAILURE_RATE_LIMITER",
            namespace_id: "19005",
            simple: { limit: 1_000, period: 60 },
          },
        ],
        d1_databases: [
          {
            binding: "CONTROL_DB",
            database_name: "alphaping-control-ingest-e2e",
            database_id: "00000000-0000-0000-0000-000000000000",
          },
          {
            binding: "TELEMETRY_DB",
            database_name: "alphaping-telemetry-ingest-e2e",
            database_id: "00000000-0000-0000-0000-000000000000",
          },
        ],
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(
    envFile,
    [
      `KEY_WRAPPING_SECRET=${wrappingKeyHex}`,
      `ENROLLMENT_TOKEN_PEPPER=${pepperHex}`,
      `CHECK_SECRET_WRAPPING_KEY=${"33".repeat(32)}`,
      "LIVE_TICKET_SECRET=e2e-live-ticket-secret-that-is-at-least-32-bytes-long",
      "",
    ].join("\n"),
    { mode: 0o600 },
  );

  const now = Date.now();
  const seedSql = `
    INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
      VALUES ('${userId}', 'Ingest E2E', 'ingest@example.test', 1, ${now}, ${now});
    INSERT INTO workspaces (id, telemetry_pk, slug, name, created_at, updated_at)
      VALUES ('${workspaceId}', 1, 'ingest-e2e', 'Ingest E2E', ${now}, ${now});
    INSERT INTO machines
      (id, telemetry_pk, workspace_id, name, sampling_interval_seconds,
       report_interval_seconds, offline_after_seconds, container_monitoring_enabled,
       desired_config_revision, created_at, updated_at)
      VALUES ('${machineId}', 1, '${workspaceId}', 'Ingest E2E machine', 10, 60, 150, 1, 1,
        ${now}, ${now});
    INSERT INTO workspaces (id, telemetry_pk, slug, name, created_at, updated_at)
      VALUES ('${victimWorkspaceId}', 2, 'ingest-victim', 'Ingest victim', ${now}, ${now});
    INSERT INTO machines
      (id, telemetry_pk, workspace_id, name, sampling_interval_seconds,
       report_interval_seconds, offline_after_seconds, container_monitoring_enabled,
       desired_config_revision, created_at, updated_at)
      VALUES ('${victimMachineId}', 2, '${victimWorkspaceId}', 'Victim machine',
        10, 60, 150, 1, 1, ${now}, ${now});
    INSERT INTO containers
      (id, workspace_id, machine_id, runtime, runtime_instance, runtime_container_id,
       name, image, first_seen_at, last_seen_at)
      VALUES ('${"42".repeat(16)}', '${victimWorkspaceId}', '${victimMachineId}',
        'docker', 'victim-runtime', 'victim-container', 'victim-name', 'victim/image:1',
        ${now - 60_000}, ${now - 60_000});
    INSERT INTO agent_enrollment_tokens
      (id, workspace_id, machine_id, token_digest, expires_at, created_by, created_at)
      VALUES ('${enrollmentId}', '${workspaceId}', '${machineId}', X'${token.digest}',
        ${now + 15 * 60_000}, '${userId}', ${now});
    INSERT INTO agent_enrollment_tokens
      (id, workspace_id, machine_id, token_digest, expires_at, created_by, created_at)
      VALUES ('${expiredEnrollmentId}', '${workspaceId}', '${machineId}', X'${expiredToken.digest}',
        ${now - 1}, '${userId}', ${now});
    INSERT INTO agent_enrollment_tokens
      (id, workspace_id, machine_id, token_digest, expires_at, revoked_at, created_by, created_at)
      VALUES ('${revokedEnrollmentId}', '${workspaceId}', '${machineId}', X'${revokedToken.digest}',
        ${now + 15 * 60_000}, ${now}, '${userId}', ${now});
  `;
  run(
    pnpm,
    [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "CONTROL_DB",
      "--local",
      "--config",
      config,
      "--persist-to",
      persistTo,
      "--command",
      seedSql,
    ],
    "Ingest E2E seed",
    { quiet: true },
  );
  run(
    pnpm,
    [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "TELEMETRY_DB",
      "--local",
      "--config",
      config,
      "--persist-to",
      persistTo,
      "--command",
      `INSERT INTO machine_latest
        (machine_pk, workspace_pk, agent_id, observed_at, received_at, state,
         cpu_permille, memory_used_bytes, memory_total_bytes, storage_used_bytes,
         storage_total_bytes, network_rx_bps, network_tx_bps, network_rx_total,
         network_tx_total, report_id)
       VALUES (1, 1, 'previous-agent', ${now - 300_000}, ${now - 300_000}, 'offline',
         0, 0, 1, 0, 1, 0, 0, 0, 0, X'00000000000000000000000000000000')`,
    ],
    "Ingest E2E offline latest seed",
    { quiet: true },
  );

  const port = await unusedPort();
  const origin = `http://127.0.0.1:${port}`;
  const processOutput = { text: "", exited: false };
  child = spawn(
    pnpm,
    [
      "exec",
      "wrangler",
      "dev",
      "--local",
      "--config",
      config,
      "--persist-to",
      persistTo,
      "--env-file",
      envFile,
      "--ip",
      "127.0.0.1",
      "--port",
      String(port),
      "--log-level",
      "error",
      "--show-interactive-dev-session=false",
    ],
    {
      cwd: root,
      env: { ...process.env, CI: "true", NO_COLOR: "1" },
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
    },
  );
  forwardTerminationSignals(child);
  const recordOutput = (chunk) => {
    processOutput.text = `${processOutput.text}${chunk}`.slice(-16_384);
  };
  child.stdout.on("data", recordOutput);
  child.stderr.on("data", recordOutput);
  child.once("exit", () => {
    processOutput.exited = true;
  });
  await waitForServer(origin, processOutput);

  for (const route of ["/v1/enroll", "/v1/reports"]) {
    const response = await fetch(`${origin}${route}`, {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: new Uint8Array(),
    });
    if (response.status !== 415) {
      throw new Error(`${route} accepted an unsupported media type with ${response.status}`);
    }
  }
  for (const [route, maximum] of [
    ["/v1/enroll", 16_384],
    ["/v1/reports", 64 * 1_024],
  ]) {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(maximum));
        controller.enqueue(new Uint8Array(1));
        controller.close();
      },
    });
    const response = await fetch(`${origin}${route}`, {
      method: "POST",
      headers: { "content-type": "application/x-protobuf" },
      body,
      duplex: "half",
    });
    if (response.status !== 400) {
      throw new Error(`${route} accepted an oversized chunked body with ${response.status}`);
    }
  }

  const sessionPath = join(temporary, "agent-session.json");
  const rotationPath = join(temporary, "agent-rotation.json");
  const query = (binding, sql) => {
    const result = run(
      pnpm,
      [
        "exec",
        "wrangler",
        "d1",
        "execute",
        binding,
        "--local",
        "--config",
        config,
        "--persist-to",
        persistTo,
        "--command",
        sql,
        "--json",
      ],
      `${binding} verification query`,
      { quiet: true },
    );
    const payload = jsonPayload(result.stdout);
    const execution = Array.isArray(payload) ? payload[0] : payload;
    if (!execution?.success || !Array.isArray(execution.results)) {
      throw new Error(`${binding} verification query did not return rows`);
    }
    return execution.results;
  };
  try {
    run(
      process.execPath,
      [
        resolve(root, "scripts/run-cargo.mjs"),
        "run",
        "--quiet",
        "-p",
        "alphaping-ingest",
        "--example",
        "ingest_e2e_client",
        "--",
        "run",
        origin,
        token.value,
        machineId,
        expiredToken.value,
        revokedToken.value,
        sessionPath,
      ],
      "Ingest protocol client",
    );
  } catch (cause) {
    throw new Error(`${cause.message}\n${processOutput.text}`.trim(), { cause });
  }
  run(
    pnpm,
    [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "CONTROL_DB",
      "--local",
      "--config",
      config,
      "--persist-to",
      persistTo,
      "--command",
      `UPDATE machines SET sampling_interval_seconds = 15, report_interval_seconds = 120,
         container_monitoring_enabled = 0, desired_config_revision = 2, updated_at = ${Date.now()}
       WHERE id = '${machineId}';
       UPDATE agents SET applied_config_revision = 2 WHERE machine_id = '${machineId}'`,
    ],
    "Agent collection config update",
    { quiet: true },
  );
  const [beforeBackfill] = query(
    "CONTROL_DB",
    `SELECT a.last_seen_at, a.agent_version, hex(m.container_catalog_digest) AS catalog_digest
     FROM agents a JOIN machines m ON m.id = a.machine_id WHERE a.machine_id = '${machineId}'`,
  );
  run(
    process.execPath,
    [
      resolve(root, "scripts/run-cargo.mjs"),
      "run",
      "--quiet",
      "-p",
      "alphaping-ingest",
      "--example",
      "ingest_e2e_client",
      "--",
      "verify-config",
      origin,
      sessionPath,
    ],
    "Agent collection config protocol client",
  );
  const [afterBackfill] = query(
    "CONTROL_DB",
    `SELECT a.last_seen_at, a.agent_version, a.applied_config_revision,
            hex(m.container_catalog_digest) AS catalog_digest
     FROM agents a JOIN machines m ON m.id = a.machine_id WHERE a.machine_id = '${machineId}'`,
  );
  if (
    !Number.isSafeInteger(beforeBackfill?.last_seen_at) ||
    afterBackfill?.last_seen_at !== beforeBackfill.last_seen_at ||
    afterBackfill.agent_version !== beforeBackfill.agent_version ||
    afterBackfill.applied_config_revision !== 2 ||
    afterBackfill.catalog_digest !== beforeBackfill.catalog_digest
  ) {
    throw new Error("durable backfill changed the current config, heartbeat, or container catalog");
  }
  const [unrouted] = query(
    "TELEMETRY_DB",
    `SELECT state, cpu_permille,
       (SELECT COUNT(*) FROM state_events WHERE reason_code = 'resource_threshold') AS alerts
     FROM machine_latest WHERE machine_pk = 1`,
  );
  if (unrouted?.state !== "healthy" || unrouted.cpu_permille !== 980 || unrouted.alerts !== 0) {
    throw new Error("unconfigured CPU threshold changed machine health or emitted an alert");
  }
  const commandNow = Date.now();
  run(
    pnpm,
    [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "CONTROL_DB",
      "--local",
      "--config",
      config,
      "--persist-to",
      persistTo,
      "--command",
      `INSERT INTO notification_channels
        (id, workspace_id, name, provider, config_ciphertext, config_nonce, created_by, created_at, updated_at)
       VALUES ('channel', '${workspaceId}', 'E2E', 'discord', X'00', zeroblob(12),
               '${userId}', ${commandNow}, ${commandNow});
       INSERT INTO notification_rules
        (id, workspace_id, resource_type, resource_id, dimension, channel_id, created_by, created_at, updated_at)
       VALUES ('rule', '${workspaceId}', 'machine', '${machineId}', 'resource', 'channel',
               '${userId}', ${commandNow}, ${commandNow});
       INSERT INTO agent_commands
        (id, workspace_id, agent_id, type, payload_json, state, not_before, expires_at,
         attempt_limit, payload_schema_version, created_by, created_at)
       SELECT '${commandId}', '${workspaceId}', id, 'check_update', '{"bypassRollout":true}',
         'pending', ${commandNow}, ${commandNow + 30 * 60_000}, 3, 1, '${userId}', ${commandNow}
       FROM agents WHERE status = 'active' LIMIT 1`,
    ],
    "Agent command seed",
    { quiet: true },
  );
  run(
    process.execPath,
    [
      resolve(root, "scripts/run-cargo.mjs"),
      "run",
      "--quiet",
      "-p",
      "alphaping-ingest",
      "--example",
      "ingest_e2e_client",
      "--",
      "verify-command",
      origin,
      sessionPath,
    ],
    "Agent command protocol client",
  );
  const rotationProposedAt = Date.now();
  run(
    pnpm,
    [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "CONTROL_DB",
      "--local",
      "--config",
      config,
      "--persist-to",
      persistTo,
      "--command",
      `UPDATE agent_keys SET valid_from = ${rotationProposedAt - 30 * 24 * 60 * 60_000}
       WHERE key_epoch = 1`,
    ],
    "Agent key rotation age seed",
    { quiet: true },
  );
  run(
    process.execPath,
    [
      resolve(root, "scripts/run-cargo.mjs"),
      "run",
      "--quiet",
      "-p",
      "alphaping-ingest",
      "--example",
      "ingest_e2e_client",
      "--",
      "verify-rotation-proposal",
      origin,
      sessionPath,
      rotationPath,
    ],
    "Agent key rotation proposal client",
  );
  const [proposedKeys] = query(
    "CONTROL_DB",
    `SELECT COUNT(*) AS key_count,
      MAX(CASE WHEN key_epoch = 1 THEN valid_until END) AS old_valid_until,
      MAX(CASE WHEN key_epoch = 2 THEN valid_from END) AS new_valid_from,
      MAX(CASE WHEN key_epoch = 2 THEN valid_until END) AS new_valid_until,
      MAX(CASE WHEN key_epoch = 2 THEN LENGTH(wrapped_data_key) END) AS wrapped_key_bytes,
      MAX(CASE WHEN key_epoch = 2 THEN LENGTH(nonce_prefix) END) AS nonce_prefix_bytes
     FROM agent_keys`,
  );
  if (
    proposedKeys?.key_count !== 2 ||
    proposedKeys.old_valid_until <= rotationProposedAt + 30 * 24 * 60 * 60_000 ||
    proposedKeys.new_valid_from < rotationProposedAt ||
    proposedKeys.new_valid_until - proposedKeys.new_valid_from !== 90 * 24 * 60 * 60_000 ||
    proposedKeys.wrapped_key_bytes !== 60 ||
    proposedKeys.nonce_prefix_bytes !== 4
  ) {
    throw new Error("key rotation proposal was not stable, wrapped, or overlap-safe");
  }
  const rotationActivatedAt = Date.now();
  run(
    process.execPath,
    [
      resolve(root, "scripts/run-cargo.mjs"),
      "run",
      "--quiet",
      "-p",
      "alphaping-ingest",
      "--example",
      "ingest_e2e_client",
      "--",
      "verify-rotation-activation",
      origin,
      sessionPath,
      rotationPath,
    ],
    "Agent key rotation activation client",
  );
  const [activatedKeys] = query(
    "CONTROL_DB",
    `SELECT
      MAX(CASE WHEN key_epoch = 1 THEN valid_until END) AS old_valid_until,
      MAX(CASE WHEN key_epoch = 2 THEN revoked_at END) AS new_revoked_at
     FROM agent_keys`,
  );
  if (
    activatedKeys?.old_valid_until < rotationActivatedAt + 23 * 60 * 60_000 ||
    activatedKeys.old_valid_until > rotationActivatedAt + 24 * 60 * 60_000 + 60_000 ||
    activatedKeys.new_revoked_at !== null
  ) {
    throw new Error("new key activation did not apply the 24-hour old-epoch overlap");
  }
  const attachmentFailureNow = Date.now();
  run(
    pnpm,
    [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "CONTROL_DB",
      "--local",
      "--config",
      config,
      "--persist-to",
      persistTo,
      "--command",
      `INSERT INTO services
        (id, telemetry_pk, workspace_id, name, created_at, updated_at)
       VALUES ('${malformedServiceId}', 3, '${workspaceId}', 'Malformed attachment service',
         ${attachmentFailureNow}, ${attachmentFailureNow});
       INSERT INTO check_configs
        (id, telemetry_pk, workspace_id, service_id, name, kind, executor_kind,
         executor_agent_id, enabled, interval_seconds, phase_seconds, timeout_ms, request_json,
         assignment_revision, created_at, updated_at)
       SELECT '${malformedCheckId}', 3, '${workspaceId}', '${malformedServiceId}',
         'Malformed attachment check', 'http', 'agent', id, 1, 60, 0, 5000, '{', 3,
         ${attachmentFailureNow}, ${attachmentFailureNow}
       FROM agents WHERE status = 'active' LIMIT 1;
       UPDATE machines SET desired_config_revision = 3, updated_at = ${attachmentFailureNow}
         WHERE id = '${machineId}';
       INSERT INTO agent_commands
        (id, workspace_id, agent_id, type, payload_json, state, not_before, expires_at,
         attempt_limit, payload_schema_version, created_by, created_at)
       SELECT '${malformedCommandId}', '${workspaceId}', id, 'check_update', '{', 'pending',
         ${attachmentFailureNow}, ${attachmentFailureNow + 30 * 60_000}, 3, 1, '${userId}',
         ${attachmentFailureNow}
       FROM agents WHERE status = 'active' LIMIT 1;
       UPDATE agent_keys SET valid_from = ${attachmentFailureNow - 30 * 24 * 60 * 60_000}
         WHERE key_epoch = 2;
       INSERT INTO agent_keys
        (agent_id, key_epoch, wrapped_data_key, wrapping_key_id, nonce_prefix,
         valid_from, valid_until)
       SELECT id, 3, X'00', 'primary', X'00000000', ${attachmentFailureNow},
         ${attachmentFailureNow + 90 * 24 * 60 * 60_000}
       FROM agents WHERE status = 'active' LIMIT 1`,
    ],
    "Malformed ACK attachment seed",
    { quiet: true },
  );
  run(
    process.execPath,
    [
      resolve(root, "scripts/run-cargo.mjs"),
      "run",
      "--quiet",
      "-p",
      "alphaping-ingest",
      "--example",
      "ingest_e2e_client",
      "--",
      "verify-ack-attachment-failures",
      origin,
      sessionPath,
      rotationPath,
    ],
    "ACK attachment failure isolation client",
  );
  const [isolatedAttachmentReport] = query(
    "TELEMETRY_DB",
    `SELECT COUNT(*) AS report_count FROM telemetry_blocks_5m
     WHERE report_id_0 = X'${"af".repeat(16)}' OR report_id_1 = X'${"af".repeat(16)}'
       OR report_id_2 = X'${"af".repeat(16)}' OR report_id_3 = X'${"af".repeat(16)}'
       OR report_id_4 = X'${"af".repeat(16)}'`,
  );
  const [isolatedAttachmentCommand] = query(
    "CONTROL_DB",
    `SELECT state, delivery_count FROM agent_commands WHERE id = '${malformedCommandId}'`,
  );
  if (
    isolatedAttachmentReport?.report_count !== 1 ||
    isolatedAttachmentCommand?.state !== "pending" ||
    isolatedAttachmentCommand.delivery_count !== 0
  ) {
    throw new Error("failed ACK attachments changed command state or blocked durable telemetry");
  }
  run(
    pnpm,
    [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "CONTROL_DB",
      "--local",
      "--config",
      config,
      "--persist-to",
      persistTo,
      "--command",
      `UPDATE workspaces SET deleted_at = ${Date.now()} WHERE id = '${workspaceId}'`,
    ],
    "Workspace soft deletion",
    { quiet: true },
  );
  run(
    process.execPath,
    [
      resolve(root, "scripts/run-cargo.mjs"),
      "run",
      "--quiet",
      "-p",
      "alphaping-ingest",
      "--example",
      "ingest_e2e_client",
      "--",
      "verify-workspace-deleted",
      origin,
      sessionPath,
    ],
    "Deleted workspace protocol client",
  );
  run(
    pnpm,
    [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "CONTROL_DB",
      "--local",
      "--config",
      config,
      "--persist-to",
      persistTo,
      "--command",
      `UPDATE workspaces SET deleted_at = NULL WHERE id = '${workspaceId}'`,
    ],
    "Workspace restoration",
    { quiet: true },
  );
  run(
    pnpm,
    [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "CONTROL_DB",
      "--local",
      "--config",
      config,
      "--persist-to",
      persistTo,
      "--command",
      `UPDATE agent_keys SET revoked_at = ${Date.now()}`,
    ],
    "Agent key revocation",
    { quiet: true },
  );
  run(
    process.execPath,
    [
      resolve(root, "scripts/run-cargo.mjs"),
      "run",
      "--quiet",
      "-p",
      "alphaping-ingest",
      "--example",
      "ingest_e2e_client",
      "--",
      "verify-revoked",
      origin,
      sessionPath,
    ],
    "Revoked Agent protocol client",
  );

  const [agent] = query(
    "CONTROL_DB",
    `SELECT a.status, a.agent_version, a.hostname, a.os_name, a.last_seen_at,
      t.used_at, k.revoked_at,
      LENGTH(k.wrapped_data_key) AS wrapped_key_bytes,
      (SELECT state FROM agent_commands WHERE id = '${commandId}') AS command_state,
      (SELECT result_code FROM agent_commands WHERE id = '${commandId}') AS command_result,
      (SELECT delivery_count FROM agent_commands WHERE id = '${commandId}') AS command_deliveries
      ,(SELECT COUNT(*) FROM containers WHERE machine_id = '${machineId}' AND deleted_at IS NULL)
        AS container_count
      ,(SELECT runtime FROM containers WHERE machine_id = '${machineId}' AND deleted_at IS NULL
        LIMIT 1) AS container_runtime
      ,(SELECT LENGTH(container_catalog_digest) FROM machines WHERE id = '${machineId}')
        AS catalog_digest_bytes
      ,(SELECT name FROM containers WHERE machine_id = '${victimMachineId}') AS victim_name
      ,(SELECT image FROM containers WHERE machine_id = '${victimMachineId}') AS victim_image
      ,(SELECT last_seen_at FROM containers WHERE machine_id = '${victimMachineId}')
        AS victim_last_seen_at
     FROM agents a JOIN agent_keys k ON k.agent_id = a.id
     JOIN agent_enrollment_tokens t ON t.used_by_agent_id = a.id`,
  );
  if (
    agent?.status !== "active" ||
    agent.agent_version !== "business-marker-1" ||
    typeof agent.hostname !== "string" ||
    agent.hostname.length === 0 ||
    typeof agent.os_name !== "string" ||
    agent.os_name.length === 0 ||
    !Number.isInteger(agent.last_seen_at) ||
    !Number.isInteger(agent.used_at) ||
    !Number.isInteger(agent.revoked_at) ||
    agent.wrapped_key_bytes !== 60 ||
    agent.command_state !== "succeeded" ||
    agent.command_result !== "no_update_available" ||
    agent.command_deliveries !== 1 ||
    agent.container_count !== 1 ||
    agent.container_runtime !== "docker" ||
    agent.catalog_digest_bytes !== 32
  ) {
    throw new Error("enrollment key wrapping or Agent latest state was not persisted");
  }
  if (
    agent.victim_name !== "victim-name" ||
    agent.victim_image !== "victim/image:1" ||
    agent.victim_last_seen_at !== now - 60_000
  ) {
    throw new Error("container catalog synchronization crossed machine or workspace scope");
  }
  const [telemetry] = query(
    "TELEMETRY_DB",
    `SELECT
      (SELECT COUNT(*) FROM telemetry_blocks_5m) AS block_count,
      (SELECT SUM((report_0 IS NOT NULL) + (report_1 IS NOT NULL) + (report_2 IS NOT NULL) +
        (report_3 IS NOT NULL) + (report_4 IS NOT NULL)) FROM telemetry_blocks_5m)
        AS populated_slots,
      (SELECT COUNT(*) FROM machine_rollups_5m WHERE machine_pk = 1
        AND cpu_steal_sample_count = sample_count AND sample_count > 0
        AND cpu_steal_total_permille * 2 = 145 * sample_count
        AND balloon_max_bytes = 268435456) AS pressure_rollups,
      (SELECT cpu_permille FROM machine_latest WHERE machine_pk = 1) AS cpu_permille,
      (SELECT load_1m_milli FROM machine_latest WHERE machine_pk = 1) AS load_1m_milli,
      (SELECT uptime_seconds FROM machine_latest WHERE machine_pk = 1) AS uptime_seconds,
      (SELECT cpu_steal_permille FROM machine_latest WHERE machine_pk = 1) AS cpu_steal_permille,
      (SELECT cpu_user_permille FROM machine_latest WHERE machine_pk = 1) AS cpu_user_permille,
      (SELECT cpu_system_permille FROM machine_latest WHERE machine_pk = 1) AS cpu_system_permille,
      (SELECT cpu_iowait_permille FROM machine_latest WHERE machine_pk = 1) AS cpu_iowait_permille,
      (SELECT cpu_pressure_10s_permille FROM machine_latest WHERE machine_pk = 1) AS cpu_pressure_10s_permille,
      (SELECT cpu_steal_median_5m_permille FROM machine_latest WHERE machine_pk = 1) AS cpu_steal_median_5m_permille,
      (SELECT balloon_bytes FROM machine_latest WHERE machine_pk = 1) AS balloon_bytes,
      (SELECT virtio_balloon_attached FROM machine_latest WHERE machine_pk = 1) AS virtio_balloon_attached,
      (SELECT state FROM machine_latest WHERE machine_pk = 1) AS machine_state,
      (SELECT container_inventory_json FROM machine_latest WHERE machine_pk = 1)
        AS container_inventory_json,
      (SELECT MAX(highest_sequence) FROM agent_replay_state) AS highest_sequence,
      (SELECT COUNT(*) FROM agent_replay_state) AS replay_epochs,
      (SELECT COUNT(*) FROM state_events WHERE previous_state = 'offline'
        AND current_state = 'healthy' AND reason_code = 'agent_report_received') AS recovery_events,
      (SELECT COUNT(*) FROM state_events WHERE previous_state = 'healthy'
        AND current_state = 'down' AND reason_code = 'resource_threshold') AS threshold_events`,
  );
  const containerInventory = JSON.parse(telemetry?.container_inventory_json ?? "null");
  if (
    ![1, 2, 3].includes(telemetry?.block_count) ||
    telemetry.populated_slots !== 6 ||
    !(telemetry.pressure_rollups > 0) ||
    telemetry.cpu_permille !== 980 ||
    telemetry.load_1m_milli !== 1250 ||
    telemetry.uptime_seconds !== 86405 ||
    telemetry.cpu_steal_permille !== 75 ||
    telemetry.cpu_user_permille !== 185 ||
    telemetry.cpu_system_permille !== 65 ||
    telemetry.cpu_iowait_permille !== 12 ||
    telemetry.cpu_pressure_10s_permille !== 33 ||
    telemetry.cpu_steal_median_5m_permille !== 61 ||
    telemetry.balloon_bytes !== 268435456 ||
    telemetry.virtio_balloon_attached !== 1 ||
    telemetry.machine_state !== "down" ||
    telemetry.highest_sequence !== 101 ||
    telemetry.replay_epochs !== 2 ||
    telemetry.recovery_events !== 1 ||
    telemetry.threshold_events !== 1 ||
    containerInventory?.runtimes?.map((runtime) => runtime.kind).join(",") !==
      "docker,colima-docker,colima-containerd,apple-container" ||
    containerInventory?.containers?.[0]?.name !== "api" ||
    containerInventory?.containers?.[0]?.state !== "running" ||
    containerInventory?.containers?.[0]?.health !== "healthy"
  ) {
    throw new Error("durable telemetry, threshold transitions, or replay state is incorrect");
  }

  console.log(
    "Ingest E2E verified D1 enrollment, block slots, container inventory, machine transitions, and replay state",
  );
} finally {
  if (child) await stopProcessTree(child);
  rmSync(temporary, { force: true, recursive: true });
}
