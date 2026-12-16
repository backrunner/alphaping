import { describe, expect, it, vi } from "vitest";

import { sendNotification } from "./providers.js";
import type { NotificationPayload } from "./types.js";

const payload: NotificationPayload = {
  workspace: "Operations",
  resourceType: "machine",
  resourceName: "edge-01",
  dimension: "availability",
  previousState: "healthy",
  currentState: "offline",
  reasonCode: "report_timeout",
  occurredAt: 1_700_000_000_000,
};

describe("notification providers", () => {
  it("rejects redirects without forwarding secrets and releases the response stream", async () => {
    const cancel = vi.fn();
    const response = new Response(new ReadableStream({ cancel }), {
      status: 307,
      headers: { location: "https://untrusted.example/collect" },
    });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
    await expect(
      sendNotification(
        "slack",
        {
          webhookUrl: "https://hooks.slack.com/services/T/B/secret",
        },
        payload,
        fetcher,
      ),
    ).resolves.toMatchObject({ ok: false, retryable: false, status: 307 });
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      "https://hooks.slack.com/services/T/B/secret",
      expect.objectContaining({ redirect: "manual" }),
    );
    expect(cancel).toHaveBeenCalledOnce();
  });
  it("uses the native AlphaPush endpoint and retries its temporary delivery failures", async () => {
    const config = { endpoint: "https://push.example.org/api/push", pushToken: "token-123" };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ success: true }))
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    expect(await sendNotification("alphapush", config, payload, fetcher)).toMatchObject({
      ok: true,
      status: 200,
    });
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe(config.endpoint);
    expect(init).toMatchObject({ method: "POST", redirect: "manual" });
    expect(JSON.parse(String(init?.body))).toEqual({
      pushToken: "token-123",
      title: "[AlphaPing] edge-01: offline",
      content: expect.stringContaining("healthy -> offline"),
      group: "AlphaPing",
    });
    expect(await sendNotification("alphapush", config, payload, fetcher)).toMatchObject({
      ok: false,
      retryable: true,
      status: 502,
    });
    expect(await sendNotification("alphapush", config, payload, fetcher)).toMatchObject({
      ok: false,
      retryable: false,
      status: 401,
    });
    for (const endpoint of [
      "https://localhost/api/push",
      "https://example.org/api/push?token=x",
      "https://example.org/collect",
    ]) {
      expect(
        await sendNotification("alphapush", { ...config, endpoint }, payload, fetcher),
      ).toMatchObject({ ok: false, retryable: false });
    }
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("never treats an HTML login page, oversized body or negative AlphaPush acknowledgement as sent", async () => {
    for (const response of [
      new Response("<html>Login</html>"),
      Response.json({ success: false }),
      Response.json({ success: true, padding: "x".repeat(65536) }),
    ]) {
      expect(
        await sendNotification(
          "alphapush",
          { endpoint: "https://push.example.org/api/push", pushToken: "abc" },
          payload,
          vi.fn<typeof fetch>().mockResolvedValue(response),
        ),
      ).toMatchObject({ ok: false, retryable: false, error: "provider_invalid_receipt" });
    }
  });
  it("sends Resend email through its HTTPS API", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 202 }));
    await expect(
      sendNotification(
        "resend",
        {
          apiKey: "re_secret",
          from: "AlphaPing <alerts@example.com>",
          recipients: ["ops@example.com"],
        },
        payload,
        fetcher,
      ),
    ).resolves.toMatchObject({ ok: true, status: 202 });
    expect(fetcher).toHaveBeenCalledWith(
      "https://api.resend.com/emails",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("rejects non-provider Discord webhook hosts without sending", async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(
      sendNotification(
        "discord",
        { webhookUrl: "https://example.com/api/webhooks/1/token" },
        payload,
        fetcher,
      ),
    ).resolves.toMatchObject({ ok: false, retryable: false });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("retries provider throttling without reading the response body", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("ignored", { status: 429 }));
    await expect(
      sendNotification(
        "slack",
        { webhookUrl: "https://hooks.slack.com/services/T/B/secret" },
        payload,
        fetcher,
      ),
    ).resolves.toEqual({
      ok: false,
      retryable: true,
      status: 429,
      error: "provider_temporarily_unavailable",
    });
  });

  it.each([
    "https://localhost/relay",
    "https://mail.localhost/relay",
    "https://mail.local/relay",
    "https://smtp.internal/relay",
    "https://singlelabel/relay",
    "https://127.0.0.1/relay",
    "https://10.0.0.5/relay",
    "https://169.254.169.254/latest/meta-data",
    "https://100.64.0.10/relay",
    "https://198.18.0.1/relay",
    "https://134744072/relay",
    "https://[::1]/relay",
    "https://[::127.0.0.1]/relay",
    "https://[::ffff:127.0.0.1]/relay",
    "https://[fc00::1]/relay",
    "https://[fe80::1]/relay",
    "https://[2001:db8::1]/relay",
    "https://[2002:a00:1::1]/relay",
  ])("blocks SSRF SMTP relayUrl %s without fetching", async (relayUrl) => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(
      sendNotification(
        "smtp",
        {
          relayUrl,
          from: "alerts@example.com",
          recipients: ["ops@example.com"],
        },
        payload,
        fetcher,
      ),
    ).resolves.toEqual({
      ok: false,
      retryable: false,
      status: null,
      error: "invalid_notification_config:relayUrl",
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([
    "https://localhost",
    "https://bark.internal",
    "https://192.168.1.10",
    "https://[::127.0.0.1]",
    "https://[fd00::1]",
  ])("blocks SSRF Bark endpoint %s without fetching", async (endpoint) => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(
      sendNotification(
        "bark",
        {
          endpoint,
          deviceKey: "device-1",
        },
        payload,
        fetcher,
      ),
    ).resolves.toEqual({
      ok: false,
      retryable: false,
      status: null,
      error: "invalid_notification_config:endpoint",
    });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
