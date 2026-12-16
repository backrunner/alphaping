# AlphaPing 模块设计

## 1. 模块边界原则

- 一个模块只拥有一类业务变化原因。
- 路由、UI、领域逻辑、存储访问和平台绑定必须分层。
- Worker 入口只做适配和 orchestration，不包含大段 SQL 或状态机。
- 共享包提供稳定 contract，不通过深层相对路径跨服务导入内部实现。
- TypeScript 禁止 `any`，Rust production path 禁止 `unwrap()`/`expect()`。

## 2. `apps/web`

### 2.1 目录

```text
apps/web/src/
├── hooks.server.ts
├── lib/
│   ├── components/
│   │   ├── ui/                 # shadcn-svelte owned source
│   │   ├── dashboard/
│   │   ├── machines/
│   │   ├── services/
│   │   ├── status/
│   │   └── admin/
│   ├── server/
│   │   ├── auth/
│   │   ├── authz/
│   │   ├── db/
│   │   ├── services/
│   │   ├── public-projection/
│   │   └── validation/
│   ├── state/
│   ├── charts/
│   └── utils/
└── routes/
    ├── (setup)/setup/
    ├── (auth)/login/
    ├── (app)/[workspace]/
    ├── status/[slug]/
    └── api/
```

### 2.2 Server hook

`hooks.server.ts` 按顺序执行：

1. correlation ID 和安全 headers。
2. installation 状态检查。
3. Better Auth session 解析并填充 `event.locals`。
4. workspace context 解析。
5. Better Auth SvelteKit handler。

业务 route 不重复解析 cookie 或 session。

### 2.3 页面模块

- Dashboard：总览指标、动态模块导航、跨资源筛选。
- Machines：compact grid、机器详情、事件和配置。
- 机器旗帜由 Web 随配置读写，contracts 校验国家或地区代码和位置。db 在现有查询中读取，公开摘要、详情和缓存仅传递显式选择且通过校验的旗帜。旧缓存缺少字段时按无旗帜显示。SVG 使用同源静态资源，不新增定位请求、轮询、D1 查询或 Agent 协议字段。
- Services：服务列表、检查编辑器、断言 builder、状态历史。
- Status：游客投影、capsule timeline、incident timeline。
- Admin：用户、grant、机器 enrollment、保留策略、系统和 Agent 更新。
- Setup：环境检查、token、管理员、workspace 和默认设置。

### 工作区 WebMCP

仅在已登录的工作区选择页和控制台按当前页面与权限注册浏览器工具。使用页面已有的授权数据，显式挑选状态字段，禁止返回完整页面对象、凭据、监控目标、请求内容、账单和审计详情。名称等用户内容按不可信数据处理。只允许站内固定目的地和当前列表内资源的导航。管理员可预填空白的新建监控表单，提交保留原页面确认和服务端鉴权。离开页面撤销工具，不支持 WebMCP 时保持原有操作。无独立 MCP 服务、后台轮询、数据库迁移或公开接口变更。

### 2.4 服务端领域服务

- `installation-service`: 初始化状态和 setup transaction。
- `machine-service`: machine CRUD、token、revision、维护窗口。
- `service-monitor-service`: service/check/assertion CRUD 和状态规则。
- `incident-service`: incident 和 append-only updates。
- `access-service`: admin/member/guest 授权和 public projection。
- `retention-policy-service`: 校验保留期和估算成本。
- `agent-command-service`: 创建受限 command，不生成任意执行 payload。

所有 mutation 使用 Zod/Valibot 等 schema 验证，并在 service 层再次执行授权。

## 2.5 独立文档站 `apps/docs`

文档提供完整的简体中文与英文版本：中文保留默认无前缀路径，英文首页为 `/en`、文档为 `/docs/en`。两个 locale 使用相同的相对内容路径配对，导航和搜索按当前语言解析，翻译覆盖通过 svedocs strict checks 检查；语言切换进入对应文章。HTML 语言、canonical 与 hreflang 跟随页面 locale，部署域名仍通过构建变量配置。

使用 svedocs 管理 Markdown 内容、路由、搜索索引、SEO 和 Markdown/llms 接口，以 Svelte 组件定制 landing、导航、阅读布局与主题。独立部署到 Cloudflare Workers + Static Assets，不导入控制面内部模块，不绑定 D1、DO、R2、登录或遥测服务。仅发布 `apps/docs/content` 中经过整理的公开文档，不自动发布 `.agents` 或评审记录。搜索在浏览器本地执行；页面预渲染，缺失路由通过 Worker 返回 404。品牌 SVG 和已标注示例的产品截图作为本地静态资源。无 schema、协议或 RBAC 变更；可独立发布、回滚。

## 3. `packages/db`

- 唯一 Drizzle schema 来源。
- 提供 D1 migration，不允许应用启动时自动修改 schema。
- repository 按领域拆分，不导出裸 `db` 给 UI route。
- 常用查询必须有 query plan 测试和索引说明。
- Better Auth schema 与业务 schema 处于同一 migration 系列，避免双工具争夺 migration 顺序。
- 生成 auth schema 后必须人工审查，再转换为项目 migration。

## 4. `packages/authz`

核心接口示意：

```ts
type Capability = 'view' | 'manage';
type ResourceType = 'dashboard' | 'machine' | 'container' | 'service' | 'incident';

interface AuthorizationQuery {
  workspaceId: string;
  principal: AuthenticatedPrincipal | GuestPrincipal;
  capability: Capability;
  resource: { type: ResourceType; id: string };
}
```

模块提供：

- `authorize(query)`：单资源判定。
- `buildScope(...)`：构建列表查询可用的 resource scope。
- `projectPublicResource(...)`：生成游客可见字段，不能直接序列化内部 entity。
- deny precedence、容器继承和 admin bypass 的纯函数测试。

## 5. `proto` 与 `crates/protocol`

### 5.1 Canonical messages

- `EnrollmentRequest/Response`
- `ReportEnvelope`
- `ReportBatch`
- `MachineSample`
- `DiskSample`
- `NetworkSample`
- `RuntimeSnapshot`
- `ContainerCatalogEntry`
- `ContainerSnapshot`
- `CheckResult`
- `AgentConfig`
- `AgentCommand`
- `CommandResult`

`.proto` 是 contract 单一来源。Rust 使用 prost 生成，TypeScript 只在测试、调试或必要 API 中生成。

### 5.2 兼容规则

- 不复用已删除 field number 或 field name，必须 `reserved`。
- 新字段默认 optional 或有可解释默认值。
- enum 第一个值为 `UNSPECIFIED = 0`。
- breaking change 提升 protocol major，并提供双版本过渡。
- envelope 版本和 protobuf message 版本分离。

## 6. `workers/ingest`

### 6.1 路由

- `POST /v1/enroll`
- `POST /v1/report`
- `POST /v1/command-result`
- `GET /healthz`

不提供浏览器管理 API。

### 6.2 内部分层

```text
src/
├── lib.rs
├── routes/
├── auth/
├── envelope/
├── replay/
├── config/
├── telemetry/
├── limits/
└── error.rs
```

职责：

- 严格 content type 和 body size。
- token/agent/key lookup。
- AEAD decrypt 和 replay/time validation。
- protobuf decode 与字段上限验证。
- 使用稳定 report ID/hash 幂等 UPSERT `TELEMETRY_DB` 5 分钟 block 的 nominal minute slot。
- 在同一 D1 batch/transaction 中更新 replay cursor、latest、已闭合 rollup 和状态事件。
- 在 report response 中返回 revision、commands 和 key rotation。

关键遥测必须在响应前完成 D1 持久化，禁止用 `waitUntil()` 延后写入。Ingest 不提供 dashboard/历史查询，也不执行大范围历史重算。

## 7. 遥测存储模块

- 代码位于 `workers/ingest/src/telemetry` 与 `packages/db` 的 telemetry repository，V1 不部署独立 Telemetry Worker。
- `telemetry_blocks_5m` 每行提供 5 个固定分钟 slot；每个 60 秒 report 写一个 slot，完整保存 6 个 10 秒 sample。
- latest 和 5m/1h rollup 服务常用查询；raw API 解码 block slots 还原所有 10 秒点。
- 采用按 resource/time 排序的 `WITHOUT ROWID` 复合主键，不为高频 raw/latest 列添加二级索引。
- 正常路径在 block 闭合时生成一条 5m rollup；迟到补报只重算受影响的 bucket。
- 容器目录只在发现变化时写关系行；容器当前快照存在 machine latest payload，避免每容器每分钟写行。

## 8. `workers/live`

- TypeScript Worker + SQLite-class Durable Object，使用 Hibernation WebSocket API。SQLite class 只是 DO 创建要求，不把 live snapshot 写入 storage。
- 入口 Worker 在进入 DO 前验证 Upgrade、ticket envelope、body/query 上限和基本路由。
- Agent credential 由 Rust Ingest 放入加密 durable ACK：10 分钟槽内 session ID/key/nonce prefix 保持稳定，ticket 最长 15 分钟有效且不包含 session key 或 ARS。
- Viewer ticket 由 Web 按 RBAC/公开投影签发，最长 5 分钟，包含允许的 resource PK/topic 和 projection profile。
- Socket attachment 仅保存身份、角色、ticket expiry 和必要 session metadata，严格低于 16,384 bytes。
- 不使用 `setInterval`/周期 alarm，不阻止 hibernation。Protocol ping/pong 由 runtime 自动处理。
- 第一个 viewer 进入时发 `LIVE_DEMAND_ON`，最后一个 viewer 离开时发 `LIVE_DEMAND_OFF`；demand 自带 TTL，Agent 不依赖 close event 才停止。
- Live frame 最多 16 KiB，使用 live-specific AES-256-GCM 和 20 秒 freshness window；Agent 在 SQLite transaction 中按 session 持久化并预占 sequence 后才加密，只广播不写 D1/DO storage。
- 当前快照可在内存丢失；viewer 连接后最多等一个 10 秒帧，期间使用 D1 latest。这是对“persist first”的明确非权威例外。
- DO 按 workspace 命名；超过 500 connections 后才按 stable shard 拆分，不使用全局单例。

## 9. `workers/checks`

- Cron 每分钟执行。
- 30 台规模直接读取 enabled task，按 interval/phase 计算当前 nominal slot；读取额度远大于写入额度。
- 使用 `UPDATE ... WHERE config_revision = ? AND last_claimed_slot < ?` 原子领取 due task；执行后再次校验 revision/claim，deterministic execution ID 绑定 check、config revision 和 nominal slot。
- 不维护高频变化的 `next_run_at` 索引；超过 500 个 central check 后才评估稳定 schedule bucket/shard。
- Agent 任务写入 `assignment_revision`；机器 `desired_config_revision` 在创建或重指派时单调递增。
- Rust Ingest 仅在 desired 高于 Agent 回报的 applied revision 时构建最多 32 个任务的完整 protobuf snapshot，展开 secret 后放入已认证的 s2c ACK。Agent 验证 revision、created time、完整内容 digest 和字段上限，SQLite commit 后才切换 scheduler。
- Cloudflare HTTP/TCP 任务在同一 Cron invocation 内以最多 5 并发有界执行，30 台目标规模不使用 Queue。
- 结果以 D1 batch 写入 `check_result_blocks_5m` slot、`check_latest`、已闭合 rollup 和状态事件。中央与 Agent 路径都在 check latest 条件写之后扫描一次当前服务 latest 集合，先插入幂等 transition event，再仅由本批实际插入的 event 通过复合主键更新 `service_latest`；禁止在事务外读取其他 check 后提交预计算服务状态，也禁止被忽略的重复 event 重放旧转换。
- Web 的 check target/policy/delete/maintenance mutation 通过 `packages/db` 共享 repository 写入 `service_state_sync_jobs` 并立即尝试同步；Checks Worker 在本轮检查落库后按 `next_attempt_at,last_attempted_at,job_key` 处理最多 50 个 due job。中央检查 latest 保存 `config_revision`，job 删除旧 revision 但保留当前 revision；job 至少保留 15 分钟并按当前 CONTROL_DB 状态重复校正，每次尝试后以 sync token 条件轮转，避免保护窗内的旧 job 饿死后续 mutation。长维护 job 在保护窗成功收敛后把 `next_attempt_at` 推进到窗口结束，届时重算并删除；失败 job 保持立即可重试。
- 每分钟复用同一 Cron 对最多 1,000 台 active machine 做有界 latest 主键读取；达到 `offline_after_seconds` 后使用 `received_at + state` 条件更新并写确定性离线事件。新 durable report 在 Ingest 同一 batch 中写恢复事件。
- 以固定 epoch、interval 和 phase 计算 nominal slot，避免执行延迟累积漂移。
- 限制每次扫描和执行数量，通过游标继续。

### 9.1 HTTP executor

- 使用 `fetch`，有绝对 timeout、redirect 上限和 response body 上限。
- 禁止访问 localhost、link-local、metadata IP 和私网地址，除非未来增加明确的私网产品能力。
- 敏感 header 只在内存中从 secret reference 展开，不写日志。
- JSONPath、header 和 status assertion 使用结构化 evaluator。

### 9.2 TCP executor

- 使用 `cloudflare:sockets` 出站 `connect()`。
- 每个 invocation 同时连接数不得超过平台限制，并设置自己的更低并发上限。
- 支持 connect、可选 TLS/startTLS 和有限 payload exchange。
- 不支持 ICMP，不显示伪造的 ping 时间。

## 10. `workers/retention`

Retention 的工作区游标记录本轮最后尝试的位置，预算用尽时下轮从尚未尝试的工作区继续。失败的工作区在下一圈重试，其他工作区和全局清理可以继续推进。

模块：

- `policy-loader`
- `d1-pruner`
- `artifact-pruner`
- `soft-delete-finalizer`
- `compactor`
- `run-recorder`

每个动作接收 batch limit、deadline 和 cursor。Cron 使用确定性 scheduled run ID；workspace 先取得 15 分钟 lease，防止重叠执行。资源 DELETE 删满一批时 cursor 停在当前资源之前，只有确认该资源没有剩余过期行才前进。CONTROL_DB 中近期到期 Agent command 转为 `expired`，超过 30 天审计窗口的 terminal/未送达命令直接分批删除，公告在失效 7 天后物理删除。当前成功 run 和 workspace cursor 落库后，每小时最多删除 100 条超过 30 天的 run history；清理失败保留成功 cursor 并在下一轮重试。运行接近 wall/CPU budget 时主动保存游标退出。

软删除 finalizer 使用配置的 `soft_delete_grace_days`。机器的历史 Agent ID 和服务的 check telemetry PK 使用 CONTROL_DB 持久游标分批遍历；每页关联项的 block/latest/rollup/event 或 Agent replay 确认清空后才推进游标。服务端为每个 check 独立生成的 secret 随已完成页删除，最后再删除关联授权和 CONTROL_DB 记录；没有 purge claim 列的 control-only 资源必须在同一 CONTROL_DB 事务内重新确认仍满足删除条件后才能删除授权。workspace 删除将未单独标记的子资源视为同时删除，只有两库都无业务行后才物理删除 workspace。跨 D1 不宣称原子性，恢复只允许在 grace window 内完成。

每个 workspace lease 内还使用结构化 JSON tree 检查 `check_configs.secret_refs_json`，每轮最多删除 50 个创建超过 24 小时且没有任何当前引用的 `check_secrets`。清理在 soft-delete 收敛之后执行；malformed 引用按空对象处理，不能阻断该 workspace 的 retention。

## 10.1 `workers/notifications`

- Cron 每分钟按入库顺序扫描 TELEMETRY_DB `notification_event_queue`，再按源事件复合主键读取 `state_events`。队列由源事件的 INSERT trigger 在同一事务内创建，使用 AUTOINCREMENT sequence；不得按 occurred_at 跳过迟到 Agent/检查事件。队列外键随源事件删除而级联删除，通知 Worker 只在 CONTROL_DB outbox 和单调 cursor 提交后分批删除已消费的队列项。
- 跨 D1 cursor 只在 delivery 持久化后推进；重复扫描由 `channel_id + event_id` deterministic key 去重。
- delivery 使用领取时的当前时间建立短 lease、最多 6 次尝试和有界指数退避。领取后重新核验 workspace、资源、规则与渠道仍有效。外部请求有 10 秒绝对 timeout，不读取无界 response body；外部服务已收到而 ACK 丢失时，无法对不支持幂等键的 provider 承诺 exactly-once。
- 终态 sent/dead delivery 按 workspace 的 audit_log_days 分批清理，以 updated_at 决定终态保留起点；pending/delivering 不因该清理被删除。
- 渠道配置使用 `NOTIFICATION_SECRET_WRAPPING_KEY` 的 AES-256-GCM envelope；AAD 绑定 workspace/channel，Web 只返回非敏感摘要。
- Provider adapter 支持 Resend、SMTP HTTPS relay、Discord、Telegram、Slack、AlphaPush 和 Bark。禁止在日志中记录 token、完整 webhook URL、收件人或消息正文。
- 单次 Cron 最多发现 100 个 event、发送 50 个 delivery、并发不超过 5；更高规模再评估 Queue，不在默认小规模路径增加三次 Queue operation。
- 规则查询只读取当前 event 的 workspace/resource/dimension，每批最多 24 个四参数键，加 LIMIT 后最多 97 个参数。

## 11. `crates/agent`

Linux sampler 只读 /proc/stat 首行差分（前八列，用户态含 nice，内核态含中断），/proc/pressure/cpu 的 some avg10，/proc/meminfo 的 Balloon 以及 sysfs 中实际绑定的 virtio_balloon 设备。在最近 5 分钟内保留最多 300 个 steal 观测值，至少 3 个有效点且跨度达到 2 分钟才提供下中位数，若仅 iowait 回退则忽略该区间的等待时间，其他计数回退或采集失败时重建基线。Dashboard 和 Live 使用同一组可空字段，历史通过已有 raw 与 rollup 按需查询。

```text
src/
├── main.rs
├── config/
├── identity/
├── sampler/
│   ├── cpu.rs
│   ├── memory.rs
│   ├── disk.rs
│   └── network.rs
├── probes/
│   ├── icmp.rs
│   ├── tcp.rs
│   └── http.rs
├── containers/
├── transport/
├── spool/
├── updater/
├── service/
└── observability/
```

### 11.1 Runtime

- Tokio current-thread runtime 为默认，只有需要时使用有限 worker threads。
- 采样、probe 和 upload 使用独立有界 channel，防止慢网络阻塞采样。
- 所有周期加入随机抖动，避免大量 Agent 同时请求。
- 动态配置通过 revision 原子替换，失败时继续使用 last-known-good。
- Agent probe 按 epoch/interval/phase 对齐，最多 32 个任务、4 个并发；HTTP/TCP/ICMP 均有绝对 timeout 和 payload/response 上限。
- 5/10 秒 probe observation 逐条先写本地 SQLite；durable report 按 check/minute 批量携带，D1 仍只写一个固定 minute slot，不能为了秒级周期把写入放大 6-12 倍。

### 11.2 本地 spool

- 固定使用 SQLite WAL，每个 sample/check event 先 commit 后才视为已采集。
- 网络上传在 current-thread runtime 的独立 task 执行，最多一个 in-flight。主循环负责 nonce 持久化、spool 修改和 authenticated ACK/config/key rotation 应用；慢上传不得阻塞采样或 probe result 落盘。退出时取消 upload task，未 ACK delivery 保留。重试等待从失败完成时开始计算。
- 每条 batch 有 report ID 和 sequence。
- 只有服务端返回经认证的 D1 durable ACK 后删除。
- 临时失败无限重试，equal-jitter 指数退避从 1 秒起且永不超过 300 秒。
- 默认 512 MiB 上限，并保留 256 MiB 或磁盘 5% 空闲；按 70/85/95% 阈值聚合未尝试的低优先级数据。
- 已尝试 delivery 不因 attempt count 或普通保留期删除，硬容量不足时必须记录 DataGap。

### 11.3 Container adapters

- `docker`: Docker Engine API，优先已有 context/socket。
- `colima`: 发现 profile 和 runtime，Docker 使用 Engine API，containerd 使用受限 CLI/API 适配。
- `apple-container`: 检测 macOS 26 Apple silicon 和 `container` service，使用官方 CLI/API 的结构化输出。
- adapter 返回统一模型和可诊断错误，不把权限不足变成空列表。

## 12. 安装器

- Shell installer 识别 OS、arch、init system，下载对应 release artifact。
- PowerShell installer 创建 Windows Service。
- 安装脚本由 control-plane origin 提供，并从同一 origin 获取固定 release manifest；校验下载长度、SHA-256 和二进制自报版本后才安装，GitHub 只承载 versioned artifact。
- 默认配置目录与二进制目录分离，升级不覆盖 identity。
- Linux 使用 `/opt/alphaping/bin` + systemd，macOS 使用 `/Library/Application Support/AlphaPing` + LaunchDaemon，Windows binary 的 `service` 子命令实现 SCM ServiceMain。
- 卸载默认保留 identity 需显式选择，完全卸载才撤销并删除。
- 安装 token 可能出现在命令历史，因此短时、一次性并允许立即撤销。

## 13. API 设计

- 浏览器管理 API 使用 JSON，错误采用稳定 `code` + 本地化 message key。
- Agent API 使用 `application/x-protobuf` 外层二进制 envelope。
- 时间统一使用 Unix milliseconds 或 protobuf Timestamp，文档必须明确。
- 字节量使用 `uint64`，速率使用 bytes per second。
- 百分比在协议中用 basis points 或明确范围的整数，避免浮点跨语言歧义。
- 所有 list API 使用 cursor pagination。

## 14. 测试模块

- `packages/testkit`: D1 fixture、fake auth principal、fake clock、public projection snapshot。
- Rust protocol golden vectors：正常、旧版本、未知字段、错误 nonce、重放和尺寸边界。
- Worker integration：Miniflare/Wrangler 本地绑定和 queue/cron handler。
- Agent integration：fake ingest server、网络中断、spool、更新回滚。
- Browser E2E：setup、添加机器、权限、服务检查、incident 和游客状态页。

## 15. 文件规模约束

- Svelte component 超过约 250 行时评估拆分 view model、子组件或 schema。
- TypeScript/Rust 模块超过约 400 行时评估按职责拆分，测试 fixture 除外。
- 不以行数机械拆分，但禁止 route、Worker entrypoint 或 `main.rs` 成为业务逻辑容器。
- 公共 helper 必须有明确领域名称，禁止 `utils.ts`/`helpers.rs` 无边界膨胀。

### 公开状态页

Web 根据当前域名绑定生成站内概览链接和规范网址，在投影缓存之外统一决定 HTML 收录指令。仅工作区管理员通过现有外观写入及审计链路设置收录范围。DB 仓库对已授权详细机器读取单一时间范围的白名单汇总列。状态域名的 robots.txt 和 sitemap.xml 仅声明当前工作区的可收录网址，复用公开资源筛选，不枚举工作区。只发布 Web 即可生效，回滚到原版会恢复禁止收录。

## Dashboard 实时更新与 AlphaPush

公开概览和列表订阅视口附近的机器，机器详情只订阅当前机器，服务详情仅刷新服务投影。切换页面时停止旧连接和待处理请求，不接受过期帧。Web 基于当前公开策略或成员 view 权限签发有界批量票据。Live Hub 在同一 workspace 内复用 Agent 帧，按票据选择字段。通知 Worker 通过原生 /api/push 发送 AlphaPush，不增加队列或轮询。
