import { afterEach, describe, expect, it, vi } from "vitest";

import { validTarget } from "./draft.ts";
import { listTools, pickerTools, workspaceTools } from "./navigation.ts";
import { registerTools, snapshot, type Registry } from "./registry.ts";
import { incidentStatus } from "./snapshots.ts";

const state = vi.hoisted(() => ({
  page: { url: new URL("https://example.test/ops/machines"), status: 200 },
  navigating: { to: null },
}));
vi.mock("$app/navigation", () => ({
  goto: async (url: URL) => {
    state.page.url = url;
  },
}));
vi.mock("$app/state", () => state);

type Tool = Parameters<Registry["registerTool"]>[0];

function browser(api: "toolManager" | "document" | "navigator") {
  const tools = new Map<string, Tool>();
  const registry: Registry = {
    registerTool(tool, { signal }) {
      tools.set(tool.name, tool);
      if (api !== "navigator") signal.addEventListener("abort", () => tools.delete(tool.name));
    },
    ...(api === "navigator"
      ? {
          unregisterTool(name: string) {
            tools.delete(name);
          },
        }
      : {}),
  };
  const frame = {
    get top() {
      return frame;
    },
    toolManager: api === "toolManager" ? registry : null,
  };
  vi.stubGlobal("window", frame);
  vi.stubGlobal("document", {
    querySelector: () => null,
    modelContext: api === "document" ? registry : undefined,
  });
  vi.stubGlobal("navigator", api === "navigator" ? { modelContext: registry } : {});
  return {
    tools,
    call(name: string, args: object = {}) {
      const tool = tools.get("alphaping_" + name);
      if (!tool) throw Error("Missing tool: " + name);
      return tool.execute(args);
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  state.page.url = new URL("https://example.test/ops/machines");
});

describe("console WebMCP", () => {
  it("leaves SSR, unsupported browsers and embedded frames alone", () => {
    expect(registerTools([])).toBeUndefined();
    const { tools } = browser("document");
    vi.stubGlobal("window", { top: {} });
    expect(registerTools([snapshot("example", "test", () => ({}))])).toBeUndefined();
    expect(tools.size).toBe(0);
    vi.stubGlobal("window", {
      get top() {
        return this;
      },
    });
    vi.stubGlobal("document", {});
    expect(registerTools([])).toBeUndefined();
  });

  it.each(["toolManager", "document", "navigator"] as const)(
    "scopes %s tools to their page",
    async (api) => {
      const { tools } = browser(api);
      const cleanup = registerTools([snapshot("read", "Read page", () => ({ count: 2 }))]);
      const tool = tools.get("read")!;
      const metadata = api === "toolManager" ? tool.naturalLanguageProperties : tool;
      expect(metadata).toMatchObject({
        description: "Read page",
        inputSchema: { additionalProperties: false },
        annotations: { readOnlyHint: true, untrustedContentHint: true },
      });
      expect(await tool.execute({})).toEqual({ count: 2 });
      expect(await tool.execute({ unexpected: 1 })).toHaveProperty("error");
      cleanup?.();
      expect(tools.size).toBe(0);
      expect(await tool.execute({})).toHaveProperty("error");
    },
  );

  it("opens only visible workspaces and keeps account and recovery information private", async () => {
    const { call } = browser("document");
    const entry = {
      id: "private",
      slug: "ops",
      role: "member",
      name: "Ops",
      recoverableUntil: null,
    } as const;
    pickerTools(() => ({ active: [entry], add: "machine", currentPage: 1, pageCount: 1 }));
    expect(await call("list_workspaces")).toEqual({
      workspaces: [{ name: "Ops", slug: "ops", role: "member" }],
      currentPage: 1,
      pageCount: 1,
    });
    expect(await call("open_workspace", { slug: "removed" })).toHaveProperty("error");
    await call("open_workspace", { slug: "ops" });
    expect(state.page.url.href).toBe("https://example.test/ops");
  });

  it("rejects hidden destinations, malformed queries and mismatched filters before routing", async () => {
    const { call } = browser("document");
    workspaceTools({
      workspace: { role: "member", slug: "ops", id: "private", name: "workspace" },
      navigation: { developer: false, machines: true, services: false },
    });
    expect(await call("workspace")).toEqual({
      role: "member",
      workspace: "ops",
      sections: ["overview", "incidents", "machines"],
    });
    for (const args of [
      {},
      { section: "add_machine" },
      { section: "services" },
      { section: "https://other.test" },
      { section: "machines", status: "maintenance" },
      { section: "machines", query: "x".repeat(101) },
      { section: "machines", query: [] },
      { section: "machines", token: "test" },
    ]) {
      expect(await call("navigate", args)).toHaveProperty("error");
    }
    expect(state.page.url.pathname).toBe("/ops/machines");
    expect(
      await call("navigate", { section: "machines", query: "a&b", status: "impaired" }),
    ).toHaveProperty("opened", true);
    expect(state.page.url.search).toBe("?q=a%26b&status=impaired");
  });

  it("reads the filtered list at invocation, scopes detail links, and preserves grouped filters", async () => {
    const { call } = browser("document");
    const items = [{ name: "A", id: "1", state: "offline", billing: "private", labels: "private" }];
    listTools("machines", () => ({
      items,
      currentPage: 1,
      pageCount: 1,
      pagination: { previousCursor: null, nextCursor: "cursor" },
    }));
    expect(await call("list_machines")).toEqual({
      items: [{ name: "A", id: "1", state: "offline" }],
      currentPage: 1,
      pageCount: 1,
      hasPrevious: false,
      hasNext: true,
    });
    items.pop();
    expect(await call("open_resource", { id: "1" })).toHaveProperty("error");
    expect(await call("turn_page", { direction: "previous" })).toHaveProperty("error");
    state.page.url.search = "?q=edge&page=1";
    await call("turn_page", { direction: "next" });
    expect(state.page.url.search).toBe("?q=edge&cursor=cursor");
  });

  it("omits incident text, internal IDs and updates", () => {
    const incident = {
      id: "private",
      title: "API",
      summary: "private",
      severity: "major",
      state: "monitoring",
      startsAt: 1,
      resolvedAt: null,
      canManage: true,
      updates: [],
      affectedServices: [{ name: "API", impact: "down", id: "private" }],
    } as const;
    expect(JSON.stringify(incidentStatus([incident]))).not.toContain("private");
  });

  it("limits service drafts to HTTP targets without credentials, query or fragment", () => {
    expect(validTarget("https://example.test/health")).toBe(true);
    for (const value of [
      "https://me:pwd@example.test",
      "https://example.test/?key=1",
      "https://example.test/#test",
      "file:///private",
      "//example.test",
      "https://",
      "https://at\nexample.test",
    ]) {
      expect(validTarget(value)).toBe(false);
    }
  });
});
