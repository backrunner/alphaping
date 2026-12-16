---
title: 告警通知
description: 配置加密通知渠道与路由规则，让服务或机器状态变化可靠送达团队。
order: 5
---

## 支持的通知渠道

管理员进入 **Admin → Notifications**，可配置以下 7 类异步通知渠道：

| 渠道类型        | 接入方式与说明                                                                                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Resend          | 通过 Resend API 发送邮件通知                                                                                                                                        |
| SMTP HTTPS 代理 | 通过部署者自管的 HTTPS Relay 转发邮件（支持认证头）                                                                                                                 |
| Discord         | 通过 Discord Webhook 推送状态变更消息                                                                                                                               |
| Telegram        | 通过 Bot Token 与 Chat ID 发送消息                                                                                                                                  |
| Slack           | 通过 Slack Incoming Webhook 推送通知                                                                                                                                |
| AlphaPush       | 在 AlphaPush 个人设置复制 Push token，填写 HTTPS 站点或 /api/push 地址和可选分组。令牌只在 JSON 请求体中发送，成功表示服务接受请求，设备显示以 AlphaPush 回执为准。 |
| Bark            | 通过 Bark 服务端 HTTPS 端点推送 iOS/macOS 实时告警                                                                                                                  |

所有渠道凭据在保存时通过 `NOTIFICATION_SECRET_WRAPPING_KEY` 加密写入 `CONTROL_DB`，保存后不再回显明文；更新凭据时采用只写覆盖。SMTP Relay、AlphaPush 与 Bark 等自定义目标地址会执行公网 SSRF 校验，拒绝私网与环回地址。

## 配置通知规则

告警默认关闭。只添加渠道不会触发告警。选择机器或服务、事件和已启用的渠道，再点击 **Add route**。每个工作区最多支持 1,000 条规则。

- **Availability** 用于机器离线和服务异常。恢复通知需要单独添加 **Recovery** 规则。
- **Resource threshold** 对选定机器启用资源判定。CPU 使用率达到 80%，或内存、磁盘使用率达到 85% 时显示降级。任一指标达到 95% 时显示故障。停用最后一条有效资源规则或对应渠道后，下次上报会解除资源异常，不发送恢复告警。
- **服务延迟**阈值为可选项。警告和故障阈值都留空时，延迟不参与状态判定。
- **静默降噪**：处于计划维护窗口内的资源不发送普通异常通知；从 `unknown` 或 `maintenance` 切回 `healthy` 也不会误发“恢复”告警。

## 异步投递与排查

独立的 `notifications` Worker 每分钟由 Cron 唤醒：

1. 按单调序列消费 `TELEMETRY_DB` 的 `notification_event_queue`，避免事件时间乱序导致的漏报。
2. 将待投递记录去重写入 `CONTROL_DB` Outbox，提交游标后再清理已消费队列回执。
3. 使用带租约与有界重试的策略执行外部投递，并在后台保留投递状态与失败摘要，便于定位目标端点超时或凭据失效。

> 跨库与外部投递遵循至少一次（at-least-once）语义：若外部接口在返回 ACK 前超时，未提供幂等键的渠道可能收到重复通知。
