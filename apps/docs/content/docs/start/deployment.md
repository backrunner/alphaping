---
title: 部署控制面
description: 准备 Cloudflare 资源，配置独立 Worker，并安全地创建第一个工作区。
order: 1
---

## 环境要求

| 工具或资源 | 要求                                                                 |
| ---------- | -------------------------------------------------------------------- |
| Node.js    | 22.17 或更新版本；仓库 CI 使用 Node.js 24                            |
| pnpm       | 12.3.4，与根目录 packageManager 一致                                 |
| Rust       | 1.96，包含 wasm32-unknown-unknown target                             |
| Cloudflare | Workers、两个 D1 数据库、WebSocket Durable Object；导出和备份使用 R2 |

控制面采用 Cloudflare 原生部署。各个 Worker 使用独立配置，并通过 bindings 连接资源。

## 获取代码

```bash
git clone https://github.com/BackRunner/alphaping.git
cd alphaping
pnpm install --frozen-lockfile
```

仓库包含可提交的配置模板，真实配置和本地 secrets 被 Git 忽略。

## 配置资源与凭据

在 `packages/db`、`apps/web` 和 `workers/*` 中，将对应的 `wrangler.<name>.template.toml` 复制为 `wrangler.<name>.toml`（已被 Git 忽略），替换模板中的资源 ID、域名、速率限制 `namespace_id`（不可保留模板占位值 `1001`–`1005`、`1010`、`1011`）和绑定。生产 Worker 名称固定为 `alphaping-<name>-production`。

- `CONTROL_DB`：账户、工作区、资源配置、通知规则与权限。
- `TELEMETRY_DB`：遥测块、最新状态、聚合与状态事件队列。
- `LIVE_HUBS`：按工作区隔离的实时 WebSocket Hub Durable Object。
- `EXPORT_BUCKET`：显式导出与备份产物（R2 存储桶）。

使用 `wrangler secret` 为各 Worker 配置生产 secrets（禁止写入 `[vars]`），共享密钥必须在相关 Worker 间保持一致：

| Secret                             | 格式要求      | 所属 Worker                 |
| ---------------------------------- | ------------- | --------------------------- |
| `BETTER_AUTH_SECRET`               | >= 32 字符    | `web`                       |
| `SETUP_TOKEN`                      | >= 32 字符    | `web`（首次 `/setup` 校验） |
| `KEY_WRAPPING_SECRET`              | 64 位十六进制 | `ingest`                    |
| `ENROLLMENT_TOKEN_PEPPER`          | 64 位十六进制 | `web`、`ingest`             |
| `CHECK_SECRET_WRAPPING_KEY`        | 64 位十六进制 | `web`、`ingest`、`checks`   |
| `LIVE_TICKET_SECRET`               | >= 32 字符    | `web`、`ingest`、`live`     |
| `NOTIFICATION_SECRET_WRAPPING_KEY` | 64 位十六进制 | `web`、`notifications`      |

若希望将对外状态页与后台管理分离到不同域名（例如 `status.example.com` 与 `admin.example.com`），将两个域名都路由到 `web` Worker，并在 `DOMAIN_ROUTES_JSON` 中将公开域名映射为 `status` 模式。详见[公开状态页](/docs/guides/status-pages)。

具体绑定与服务对应关系以仓库的[架构规范](https://github.com/BackRunner/alphaping/blob/main/.agents/02-architecture.md)和[安全协议配置](https://github.com/BackRunner/alphaping/blob/main/.agents/05-agent-protocol-security.md)为准。

> 文档站 `apps/docs` 是独立的公开站点，不需要绑定你的监控数据库。部署监控实例时只需部署控制面所需的 6 个 Worker（`web`、`ingest`、`live`、`checks`、`notifications`、`retention`）。

## 验证与数据库迁移

先运行本地验证，确认依赖、代码和迁移链可用：

```bash
pnpm db:validate
pnpm build
pnpm workers:list
pnpm workers:deploy --all --env production --dry-run
```

`--dry-run` 只检查构建与部署配置，不会创建线上资源或执行数据库迁移。填好 `packages/db/wrangler.db.toml` 后，按顺序对远端两个 D1 数据库应用迁移：

```bash
pnpm exec wrangler d1 migrations apply CONTROL_DB --remote --config packages/db/wrangler.db.toml
pnpm exec wrangler d1 migrations apply TELEMETRY_DB --remote --config packages/db/wrangler.db.toml
```

迁移文件位于 `packages/db/migrations`。已有实例升级前请先通过 Cloudflare D1 Time Travel 确认恢复点，或执行 `pnpm db:backup` 与 `pnpm db:restore:verify` 完成显式备份与本地恢复演练，详见[备份与恢复指南](https://github.com/BackRunner/alphaping/blob/main/.agents/13-d1-backup-and-recovery.md)。

## 部署与初始化

使用真实 Wrangler 配置完成各个服务的部署。部署脚本可按服务执行，例如：

```bash
pnpm workers:deploy --worker web --env production
```

这条命令会真正部署 Web Worker；运行前需要已经准备好依赖资源、服务和迁移。其他 Worker 同样按 `pnpm workers:list` 中的名称部署。

打开控制面 `/setup`，按提示验证环境和 setup token，创建管理员、工作区与默认 dashboard，设置保留期和公开策略。初始化完成后关闭公开注册，后续成员通过管理员邀请加入。

## 下一步

完成[生产 Agent 签名发布配置](https://github.com/BackRunner/alphaping/blob/main/.agents/12-release-and-agent-updates.md)后，[安装 Agent](/docs/start/agent)。也可以先[添加 Cloudflare 服务检查](/docs/guides/services)。
