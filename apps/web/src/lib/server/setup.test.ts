import { describe, expect, it } from "vitest";

import { initializeInstallation } from "./setup.js";

const setupToken = "s".repeat(32);
function mockInstallDatabase(installed: boolean): D1Database {
  return {
    prepare(query: string) {
      if (!query.includes("FROM installations WHERE state = 'complete'")) {
        throw new Error("invalid setup input reached database mutations");
      }
      return {
        first: async () => (installed ? { installed: 1 } : null),
      };
    },
    batch() {
      throw new Error("invalid setup input reached database mutations");
    },
  } as unknown as D1Database;
}

const uninitializedDatabase = mockInstallDatabase(false);
const initializedDatabase = mockInstallDatabase(true);

const validInput = {
  token: setupToken,
  name: "AlphaPing Administrator",
  email: "admin@example.test",
  password: "correct horse battery staple",
  workspaceName: "Operations",
  workspaceSlug: "operations",
  rawDays: 7,
  defaultSamplingIntervalSeconds: 10,
  dashboardVisibility: "private" as const,
};

describe("installation setup validation", () => {
  it("rejects post-install requests with 409 before probing setup token or input fields", async () => {
    await expect(
      initializeInstallation(initializedDatabase, setupToken, {
        ...validInput,
        token: "wrong-token",
        name: "x",
      }),
    ).rejects.toMatchObject({ status: 409, body: { message: "AlphaPing is already initialized" } });
  });

  it.each([
    ["short administrator name", { name: "a" }],
    ["long administrator name", { name: "a".repeat(81) }],
    ["invalid administrator email", { email: "not-an-email" }],
    ["long administrator email", { email: `${"a".repeat(250)}@example.test` }],
    ["short password", { password: "short" }],
    ["long password", { password: "p".repeat(129) }],
    ["short workspace name", { workspaceName: "a" }],
    ["long workspace name", { workspaceName: "w".repeat(81) }],
  ])("rejects %s before mutating D1", async (_label, override) => {
    await expect(
      initializeInstallation(uninitializedDatabase, setupToken, { ...validInput, ...override }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("identifies the setup step for administrator and workspace errors", async () => {
    await expect(
      initializeInstallation(uninitializedDatabase, setupToken, {
        ...validInput,
        email: "admin@invalid",
      }),
    ).rejects.toMatchObject({ status: 400, body: { step: 3 } });
    await expect(
      initializeInstallation(uninitializedDatabase, setupToken, {
        ...validInput,
        workspaceSlug: "Bad Path",
      }),
    ).rejects.toMatchObject({ status: 400, body: { step: 4 } });
  });

  it("rejects an oversized setup token before mutating D1", async () => {
    await expect(
      initializeInstallation(uninitializedDatabase, setupToken, {
        ...validInput,
        token: "t".repeat(513),
      }),
    ).rejects.toMatchObject({ status: 403 });
  });
});
