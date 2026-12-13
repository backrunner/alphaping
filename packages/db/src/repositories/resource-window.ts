export interface ResourceWindowRequest {
  cursor?: string | null;
  direction?: string | null;
  query?: string | null;
}

export interface ResourcePagination {
  previousCursor: string | null;
  nextCursor: string | null;
}

type ResourceKey = { name: string; id: string; type?: string };
function decode(value: string | null | undefined): [string, string, string] | null {
  if (!value || value.length > 2048) return null;
  try {
    const key: unknown = JSON.parse(value);
    if (Array.isArray(key) && key.length === 3 && key.every((part) => typeof part === "string")) {
      return key as [string, string, string];
    }
  } catch {
    // Invalid or old links start at the first result.
  }
  return null;
}

// Match ORDER BY name, id, type. A single resource type only needs the first two keys.
export function resourceWindow(request: ResourceWindowRequest) {
  const key = decode(request.cursor);
  const backwards = !!key && request.direction === "before";
  return {
    query: request.query?.trim().slice(0, 100) ?? "",
    key,
    comparison: backwards ? "<" : ">",
    order: backwards ? "DESC" : "ASC",
    page<T extends ResourceKey>(results: readonly T[], limit: number) {
      const rows = results.slice(0, limit);
      if (backwards) rows.reverse();
      const more = results.length > limit;
      function cursor(row: ResourceKey | undefined) {
        return row ? JSON.stringify([row.name, row.id, row.type ?? ""]) : (request.cursor ?? null);
      }
      const pagination: ResourcePagination = {
        previousCursor: (backwards ? more : key) ? cursor(rows[0]) : null,
        nextCursor: (backwards ? key : more) ? cursor(rows.at(-1)) : null,
      };
      return { rows, pagination };
    },
  };
}
