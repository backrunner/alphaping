---
title: Deploy the control plane
description: Prepare Cloudflare resources, configure each Worker and securely create your first workspace.
order: 1
---

## Prerequisites

| Tool or resource | Requirement                                                                          |
| ---------------- | ------------------------------------------------------------------------------------ |
| Node.js          | 22.17 or newer; repository CI uses Node.js 24                                        |
| pnpm             | 12.3.4, matching the root packageManager field                                       |
| Rust             | 1.96, including the wasm32-unknown-unknown target                                    |
| Cloudflare       | Workers, two D1 databases and a WebSocket Durable Object; R2 for exports and backups |

The control plane uses Cloudflare-native deployment. Each Worker has its own configuration and connects to resources through bindings.

## Get the code

```bash
git clone https://github.com/BackRunner/alphaping.git
cd alphaping
pnpm install --frozen-lockfile
```

The repository includes configuration templates. Real deployment configurations and local secrets are ignored by Git.

## Configure resources and credentials

In `packages/db`, `apps/web` and `workers/*`, copy each `wrangler.<name>.template.toml` to `wrangler.<name>.toml` (ignored by Git). Replace template resource IDs, domains, rate-limit `namespace_id` values (do not keep placeholder IDs `1001`–`1005`, `1010`, or `1011`), and bindings. Production Worker names follow `alphaping-<name>-production`.

- `CONTROL_DB`: accounts, workspaces, resource configuration, notification rules and permissions.
- `TELEMETRY_DB`: telemetry blocks, latest state, aggregates and the state-event queue.
- `LIVE_HUBS`: workspace-isolated live WebSocket hub Durable Objects.
- `EXPORT_BUCKET`: explicit exports and backup artifacts (R2 bucket).

Configure production secrets via `wrangler secret` (never commit them or place them in `[vars]`), keeping shared secrets identical across the Workers that read or verify them:

| Secret                             | Format       | Workers                           |
| ---------------------------------- | ------------ | --------------------------------- |
| `BETTER_AUTH_SECRET`               | >= 32 chars  | `web`                             |
| `SETUP_TOKEN`                      | >= 32 chars  | `web` (first-time `/setup` check) |
| `KEY_WRAPPING_SECRET`              | 64 hex chars | `ingest`                          |
| `ENROLLMENT_TOKEN_PEPPER`          | 64 hex chars | `web`, `ingest`                   |
| `CHECK_SECRET_WRAPPING_KEY`        | 64 hex chars | `web`, `ingest`, `checks`         |
| `LIVE_TICKET_SECRET`               | >= 32 chars  | `web`, `ingest`, `live`           |
| `NOTIFICATION_SECRET_WRAPPING_KEY` | 64 hex chars | `web`, `notifications`            |

To serve your public status page and management console on separate hostnames (for example `status.example.com` and `admin.example.com`), route both hostnames to the `web` Worker and map the guest hostname to `"kind": "status"` in `DOMAIN_ROUTES_JSON`. See [Public status pages](/docs/guides/status-pages).

For the exact service bindings and security configuration, follow the repository's [architecture specification](https://github.com/BackRunner/alphaping/blob/main/.agents/02-architecture.md) and [protocol security configuration](https://github.com/BackRunner/alphaping/blob/main/.agents/05-agent-protocol-security.md).

> The documentation application, `apps/docs`, is a separate public site. It does not need your monitoring databases. A monitoring deployment requires the six control-plane Workers (`web`, `ingest`, `live`, `checks`, `notifications` and `retention`).

## Validate and migrate databases

Validate the local environment, dependencies and migration chain first:

```bash
pnpm db:validate
pnpm build
pnpm workers:list
pnpm workers:deploy --all --env production --dry-run
```

`--dry-run` checks builds and deployment configuration. It does not create remote resources or apply database migrations. After configuring `packages/db/wrangler.db.toml`, apply both remote D1 migration chains in order:

```bash
pnpm exec wrangler d1 migrations apply CONTROL_DB --remote --config packages/db/wrangler.db.toml
pnpm exec wrangler d1 migrations apply TELEMETRY_DB --remote --config packages/db/wrangler.db.toml
```

Migration files live in `packages/db/migrations`. Before upgrading an existing installation, verify your D1 Time Travel restore point or run `pnpm db:backup` and `pnpm db:restore:verify` to create and test an explicit SQL backup; consult the [backup and recovery guide](https://github.com/BackRunner/alphaping/blob/main/.agents/13-d1-backup-and-recovery.md).

## Deploy and initialize

Deploy each service using your real Wrangler configuration. The deployment script can target individual services, for example:

```bash
pnpm workers:deploy --worker web --env production
```

This command performs a real deployment of the Web Worker. Prepare its dependencies, resources and migrations before running it. Deploy other Workers by the names shown in `pnpm workers:list`.

Open `/setup` on the control plane. Validate the environment and setup token, create an administrator, workspace and default dashboard, then choose retention and public-access settings. Public registration closes after initialization; administrators invite subsequent members.

## Next steps

Configure [signed production Agent releases](https://github.com/BackRunner/alphaping/blob/main/.agents/12-release-and-agent-updates.md), then [install an Agent](/docs/start/agent). You can also start by [adding Cloudflare service checks](/docs/guides/services).
