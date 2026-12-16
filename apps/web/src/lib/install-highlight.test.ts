import { expect, it } from "vitest";
import { installCommand } from "./install-command.js";
import { highlightInstallCommand } from "./install-highlight.js";

it.each(["unix", "windows"] as const)(
  "preserves every character of the %s installation command",
  (mode) => {
    const command = installCommand(mode, {
      machineId: "machine",
      token: "test'<tag> $script &",
      ingestOrigin: "https://ingest.example.org",
      installOrigin: "https://admin.example.org",
      checksum: "a".repeat(64),
    });
    const parts = highlightInstallCommand(mode, command);
    expect(parts.map((part) => part.text).join("")).toBe(command);
    expect(parts).toContainEqual({
      kind: "command",
      text: mode === "unix" ? "curl" : "Invoke-WebRequest",
    });
    expect(parts).toContainEqual({
      kind: "option",
      text: mode === "unix" ? "--connect-timeout" : "-TimeoutSec",
    });
    expect(
      parts.some((part) => part.kind === "string" && part.text.includes("<tag> $script &")),
    ).toBe(true);
  },
);
