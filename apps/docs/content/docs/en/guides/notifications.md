---
title: Notifications
description: Configure encrypted notification channels and routing rules so service and machine state changes reach your team reliably.
order: 5
---

## Supported channels

Administrators can open **Admin → Notifications** to configure seven asynchronous channel types:

| Channel          | Integration notes                                                                                                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Resend           | Sends alert emails through the Resend API                                                                                                                                                                    |
| SMTP HTTPS relay | Forwards email through a deployer-controlled HTTPS relay with optional auth                                                                                                                                  |
| Discord          | Posts state change messages to a Discord webhook                                                                                                                                                             |
| Telegram         | Sends notifications using a Bot Token and Chat ID                                                                                                                                                            |
| Slack            | Delivers alerts through a Slack Incoming Webhook                                                                                                                                                             |
| AlphaPush        | Enter the HTTPS site or /api/push URL, a push token from your AlphaPush profile and an optional group. The token travels in the JSON body. Success means API acceptance. Check device receipts in AlphaPush. |
| Bark             | Pushes real-time alerts to iOS/macOS via a Bark HTTPS endpoint                                                                                                                                               |

Channel credentials are encrypted at rest in `CONTROL_DB` using `NOTIFICATION_SECRET_WRAPPING_KEY` and are never displayed again in plaintext; updates replace the stored secret write-only. Custom endpoints such as SMTP relays, AlphaPush and Bark servers are validated against SSRF rules and reject private or loopback targets.

## Configure notification rules

Alerts are off by default. Adding a channel alone sends no alerts. Choose a machine or service, an event and an active channel, then select **Add route**. Each workspace supports up to 1,000 routes.

- **Availability** covers offline machines and service failures. **Recovery** is a separate opt-in event.
- **Resource threshold** enables health checks for the selected machine. CPU usage at 80% or memory or disk usage at 85% marks it degraded. At 95% for any of these metrics it is down. Disabling the last active resource route or its channel clears the resource warning on the next report without sending a recovery alert.
- **Service latency** thresholds are optional. Leave the warning and failure fields blank to monitor availability without evaluating latency.
- **Noise suppression**: resources inside a maintenance window suppress ordinary outage alerts, and transitions from `unknown` or `maintenance` to `healthy` do not emit spurious recovery notifications.

## Asynchronous delivery and troubleshooting

The dedicated `notifications` Worker runs every minute on a Cron trigger:

1. Consumes `notification_event_queue` in `TELEMETRY_DB` by monotonic sequence so out-of-order timestamps never drop an event.
2. Writes deduplicated delivery jobs into the `CONTROL_DB` outbox and deletes consumed queue receipts only after the control cursor commits.
3. Delivers outbound notifications with bounded leases and retries, recording delivery status and sanitized failure summaries for troubleshooting timeouts or invalid credentials.

> Cross-database and outbound delivery follow at-least-once semantics: if an external provider times out before returning an acknowledgement, providers without idempotency keys may receive a duplicate message.
