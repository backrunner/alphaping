import { describe, expect, it } from "vitest";

import { agentReleaseResponse } from "#lib/server/agent-release.ts";

function requestManifest(manifest: string): Response {
  return agentReleaseResponse("linux-x86_64", manifest);
}

describe("Agent release manifest", () => {
  it("rejects JSON values that are not manifest objects with a controlled error", () => {
    for (const manifest of ["null", "[]", '"release"']) {
      expect(() => requestManifest(manifest)).toThrowError(
        expect.objectContaining({ status: 503 }),
      );
    }
  });

  it("returns a validated release target", async () => {
    const response = requestManifest(
      JSON.stringify({
        "linux-x86_64": {
          version: "1.2.3",
          length: 1024,
          sha256: "a".repeat(64),
        },
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toContain("1.2.3 1024");
  });

  it("rejects release manifests whose semantic version exceeds 64 characters", () => {
    const overlongVersion = `1.2.3-${"a".repeat(59)}`;
    expect(overlongVersion).toHaveLength(65);
    expect(() =>
      requestManifest(
        JSON.stringify({
          "linux-x86_64": {
            version: overlongVersion,
            length: 1024,
            sha256: "a".repeat(64),
          },
        }),
      ),
    ).toThrowError(expect.objectContaining({ status: 503 }));
  });
});
