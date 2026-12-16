import { describe, expect, it } from "vitest";

import { parseNotificationChannelConfig } from "./notifications.js";

describe("notification channel validation", () => {
  it("normalizes AlphaPush instance URLs and rejects secrets in destination URLs", () => {
    const input = { pushToken: "push-token", group: "Ops" };
    for (const endpoint of ["https://push.example.org", "https://push.example.org/api/push"])
      expect(parseNotificationChannelConfig("alphapush", { endpoint, ...input })).toEqual({
        endpoint: "https://push.example.org/api/push",
        ...input,
      });
    for (const endpoint of [
      "https://127.0.0.1",
      "http://push.example.org",
      "https://push.example.org/api/push?token=bad",
      "https://push.example.org/other",
    ])
      expect(() => parseNotificationChannelConfig("alphapush", { endpoint, ...input })).toThrow();
  });
  it("normalizes Resend recipients without retaining unrelated fields", () => {
    expect(
      parseNotificationChannelConfig("resend", {
        apiKey: "re_secret",
        from: "AlphaPing <alerts@example.com>",
        recipients: "ops@example.com, dev@example.com\nops@example.com",
        relayToken: "must-not-leak",
      }),
    ).toEqual({
      apiKey: "re_secret",
      from: "AlphaPing <alerts@example.com>",
      recipients: ["ops@example.com", "dev@example.com"],
      replyTo: null,
    });
  });

  it("supports SMTP only through an HTTPS relay", () => {
    expect(() =>
      parseNotificationChannelConfig("smtp", {
        relayUrl: "smtp://mail.example.com:587",
        from: "alerts@example.com",
        recipients: "ops@example.com",
      }),
    ).toThrow();
  });

  it("restricts provider webhooks to their official hosts", () => {
    expect(() =>
      parseNotificationChannelConfig("slack", {
        webhookUrl: "https://example.com/services/T/B/token",
      }),
    ).toThrow();
    expect(
      parseNotificationChannelConfig("discord", {
        webhookUrl: "https://discord.com/api/webhooks/123/token",
      }),
    ).toEqual({ webhookUrl: "https://discord.com/api/webhooks/123/token" });
  });

  it("blocks local, private, CGNAT, benchmarking, and non-global IPv6 SSRF targets for SMTP and Bark", () => {
    const blockedOrigins = [
      "https://localhost/relay",
      "https://relay.localhost/send",
      "https://relay.local/send",
      "https://relay.internal/send",
      "https://intranet/send",
      "https://0.0.0.0/send",
      "https://127.0.0.1/send",
      "https://10.0.0.1/send",
      "https://100.64.0.1/send",
      "https://169.254.169.254/send",
      "https://172.16.0.1/send",
      "https://192.168.1.1/send",
      "https://198.18.0.1/send",
      "https://224.0.0.1/send",
      "https://240.0.0.1/send",
      "https://[::1]/send",
      "https://[::7f00:1]/send",
      "https://[::ffff:127.0.0.1]/send",
      "https://[2001:db8::1]/send",
      "https://[fc00::1]/send",
      "https://[fd12:3456::1]/send",
      "https://[fe80::1]/send",
      "https://[2002:7f00:1::1]/send",
      "https://[2002:6440:1::1]/send",
    ];
    for (const url of blockedOrigins) {
      expect(() =>
        parseNotificationChannelConfig("smtp", {
          relayUrl: url,
          from: "alerts@example.com",
          recipients: "ops@example.com",
        }),
      ).toThrow();
      expect(() =>
        parseNotificationChannelConfig("bark", {
          endpoint: url,
          deviceKey: "device-key-1",
        }),
      ).toThrow();
    }

    for (const allowedUrl of [
      "https://relay.example.com/send",
      "https://8.8.8.8/send",
      "https://[2606:4700:4700::1111]/send",
      "https://[2002:808:808::1]/send",
    ]) {
      expect(
        parseNotificationChannelConfig("smtp", {
          relayUrl: allowedUrl,
          from: "alerts@example.com",
          recipients: "ops@example.com",
        }),
      ).toMatchObject({ relayUrl: allowedUrl });
    }
  });
});
