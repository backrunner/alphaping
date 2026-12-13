---
title: Notifications
description: Configure encrypted notification channels and routing rules so service and machine state changes reach your team reliably.
order: 5
---

## Supported channels

Administrators can open **Admin → Notifications** to configure six asynchronous channel types:

| Channel          | Integration notes                                                           |
| ---------------- | --------------------------------------------------------------------------- |
| Resend           | Sends alert emails through the Resend API                                   |
| SMTP HTTPS relay | Forwards email through a deployer-controlled HTTPS relay with optional auth |
| Discord          | Posts state change messages to a Discord webhook                            |
| Telegram         | Sends notifications using a Bot Token and Chat ID                           |
| Slack            | Delivers alerts through a Slack Incoming Webhook                            |
| Bark             | Pushes real-time alerts to iOS/macOS via a Bark HTTPS endpoint              |

Channel credentials are encrypted at rest in `CONTROL_DB` using `NOTIFICATION_SECRET_WRAPPING_KEY` and are never displayed again in plaintext; updates replace the stored secret write-only. Custom endpoints such as SMTP relays and Bark servers are validated against SSRF rules and reject private or loopback targets.

## Configure notification rules

Each workspace supports up to 1,000 notification rules combining:

- **Scope**: the entire workspace, a specific service, or a specific machine.
- **Transitions**: degraded, down/offline, and recovered events.
- **Noise suppression**: resources inside a maintenance window suppress ordinary outage alerts, and transitions from `unknown` or `maintenance` to `healthy` do not emit spurious recovery notifications.

## Asynchronous delivery and troubleshooting

The dedicated `notifications` Worker runs every minute on a Cron trigger:

1. Consumes `notification_event_queue` in `TELEMETRY_DB` by monotonic sequence so out-of-order timestamps never drop an event.
2. Writes deduplicated delivery jobs into the `CONTROL_DB` outbox and deletes consumed queue receipts only after the control cursor commits.
3. Delivers outbound notifications with bounded leases and retries, recording delivery status and sanitized failure summaries for troubleshooting timeouts or invalid credentials.

> Cross-database and outbound delivery follow at-least-once semantics: if an external provider times out before returning an acknowledgement, providers without idempotency keys may receive a duplicate message.
