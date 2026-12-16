import { goto } from "$app/navigation";
import { navigating, page } from "$app/state";
import type { ResourcePagination, WorkspaceShellData } from "@alphaping/db";
import { choice, field, registerTools, snapshot } from "./registry.ts";

const machineStates = ["online", "impaired", "offline", "unknown"];
const serviceStates = ["healthy", "degraded", "down", "impaired", "maintenance", "unknown"];

function destinations(shell: WorkspaceShellData) {
  const paths = new Map([
    ["overview", ""],
    ["incidents", "/incidents"],
  ]);
  if (shell.navigation.machines) paths.set("machines", "/machines");
  if (shell.navigation.services) paths.set("services", "/services");
  if (shell.workspace.role === "admin" && shell.navigation.developer) {
    paths.set("add_machine", "/admin?type=machine");
    paths.set("add_service", "/admin?type=service");
    for (const section of ["access", "settings", "appearance", "notifications", "audit"]) {
      paths.set(section, "/admin/" + section);
    }
  }
  return paths;
}

async function open(url: URL) {
  if (navigating.to || url.origin !== page.url.origin) return { error: "Navigation unavailable." };
  if (document.querySelector("form[data-monitor-edited]")) {
    return { error: "Review the edited monitor before leaving Resources." };
  }
  await goto(url);
  if (page.status !== 200 || page.url.pathname !== url.pathname || page.url.search !== url.search) {
    return { error: "Could not open this page. Check access and session." };
  }
  return { opened: true, next: "Discover tools on the new page." };
}

export function workspaceTools(shell: WorkspaceShellData) {
  const paths = destinations(shell);
  const sections = [...paths.keys()];
  return registerTools([
    snapshot(
      "alphaping_workspace",
      "Identify this signed-in workspace and available sections.",
      () => ({
        workspace: shell.workspace.slug,
        role: shell.workspace.role,
        sections,
      }),
    ),
    {
      name: "alphaping_navigate",
      description:
        "Open a workspace section. Optional filters replace existing ones. Navigation can discard unsaved edits.",
      properties: {
        section: choice("Destination in this workspace", sections),
        query: field(
          "Name search for machines, services or notifications. Never include secrets.",
          100,
        ),
        status: choice(
          "Machines: online, impaired, offline, unknown. Services: healthy, degraded, down, impaired, maintenance, unknown. Incidents: active.",
          [...new Set([...machineStates, ...serviceStates, "active"])],
        ),
      },
      required: ["section"],
      run({ section = "", query, status }) {
        const path = paths.get(section);
        if (path === undefined) return { error: "Section unavailable." };
        const url = new URL("/" + encodeURIComponent(shell.workspace.slug) + path, page.url.origin);
        if (query) {
          if (!["machines", "services", "notifications"].includes(section))
            return { error: "Search unavailable here." };
          url.searchParams.set("q", query);
        }
        if (status) {
          if (section === "incidents" && status === "active") url.searchParams.set("state", status);
          else if (
            (section === "machines" && machineStates.includes(status)) ||
            (section === "services" && serviceStates.includes(status))
          )
            url.searchParams.set("status", status);
          else return { error: "Unsupported filter for this section." };
        }
        return open(url);
      },
    },
  ]);
}

type Resource = { id: string; name: string; state: string };
type List = {
  items: readonly Resource[];
  currentPage: number;
  pageCount: number;
  pagination?: ResourcePagination;
};

export function listTools(kind: "machines" | "services", read: () => List) {
  return registerTools([
    snapshot(
      "alphaping_list_" + kind,
      "List status and IDs on this filtered page. Use alphaping_navigate for a new search.",
      () => {
        const { items, currentPage, pageCount, pagination } = read();
        return {
          items: items.map(({ id, name, state }) => ({ id, name, state })),
          currentPage,
          pageCount,
          hasNext: currentPage < pageCount || !!pagination?.nextCursor,
          hasPrevious: currentPage > 1 || !!pagination?.previousCursor,
        };
      },
    ),
    {
      name: "alphaping_open_resource",
      description: "Open details for an ID from the visible resource list.",
      properties: { id: field("Visible resource ID", 128) },
      required: ["id"],
      run({ id }) {
        if (!id || !read().items.some((item) => item.id === id))
          return { error: "Resource unavailable." };
        return open(new URL(page.url.pathname + "/" + encodeURIComponent(id), page.url.origin));
      },
    },
    turnPage(read),
  ]);
}

type Paging = Omit<List, "items">;
function turnPage(read: () => Paging) {
  return {
    name: "alphaping_turn_page",
    description:
      "Move by one page, keeping filters. Crossing a machine group opens its first page.",
    properties: { direction: choice("List direction", ["next", "previous"]) },
    required: ["direction"],
    run({ direction }: Record<string, string>) {
      const { currentPage, pageCount, pagination } = read();
      const url = new URL(page.url.href);
      const forward = direction === "next";
      const target = currentPage + (forward ? 1 : -1);
      if (target > 0 && target <= pageCount) url.searchParams.set("page", String(target));
      else {
        const cursor = forward ? pagination?.nextCursor : pagination?.previousCursor;
        if (!cursor) return { error: "No further pages." };
        url.searchParams.delete("page");
        url.searchParams.set("cursor", cursor);
        if (forward) url.searchParams.delete("direction");
        else url.searchParams.set("direction", "before");
      }
      return open(url);
    },
  };
}

type Workspace = { slug: string; name: string; role: "admin" | "member" };
export function pickerTools(
  read: () => Paging & { active: readonly Workspace[]; add: "machine" | "service" | null },
) {
  return registerTools([
    snapshot("alphaping_list_workspaces", "List active workspaces visible on this page.", () => {
      const { active, currentPage, pageCount } = read();
      return {
        workspaces: active.map(({ slug, name, role }) => ({ slug, name, role })),
        currentPage,
        pageCount,
      };
    }),
    {
      name: "alphaping_open_workspace",
      description: "Open one active workspace from the current page.",
      properties: { slug: field("Workspace slug from alphaping_list_workspaces", 128) },
      required: ["slug"],
      run({ slug }) {
        const { active, add } = read();
        const workspace = active.find((entry) => entry.slug === slug);
        if (!workspace) return { error: "Workspace unavailable." };
        const path = "/" + encodeURIComponent(workspace.slug);
        const suffix = add && workspace.role === "admin" ? "/admin?type=" + add : "";
        return open(new URL(path + suffix, page.url.origin));
      },
    },
    turnPage(read),
  ]);
}
