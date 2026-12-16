type Field = {
  type: "string";
  description: string;
  minLength: number;
  maxLength: number;
  enum?: readonly string[];
};

export function field(description: string, maxLength: number, minLength = 1): Field {
  return { type: "string", description, minLength, maxLength };
}

export function choice(description: string, values: readonly string[]): Field {
  return { ...field(description, Math.max(...values.map((value) => value.length))), enum: values };
}

type Fields = Record<string, Field>;
type Tool = {
  name: string;
  description: string;
  properties?: Fields;
  required?: string[];
  readOnly?: boolean;
  run: (input: Record<string, string>) => object | Promise<object>;
};

// The draft separates registration from discovery. Chrome also ships earlier API shapes.
export interface Registry {
  registerTool(
    tool: {
      name: string;
      execute: (input: unknown) => Promise<object>;
      naturalLanguageProperties?: object;
      description?: string;
      inputSchema?: object;
    },
    options: { signal: AbortSignal },
  ): void | Promise<void>;
  unregisterTool?(name: string): void;
}

function parse(raw: unknown, fields: Fields, required: string[]) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const args: Record<string, string> = Object.create(null);
  for (const [key, value] of Object.entries(raw)) {
    const spec = fields[key];
    if (
      !Object.hasOwn(fields, key) ||
      !spec ||
      typeof value !== "string" ||
      value.length > spec.maxLength ||
      value.trim().length < spec.minLength ||
      (spec.enum && !spec.enum.includes(value))
    )
      return null;
    args[key] = value.trim();
  }
  return required.every((key) => Object.hasOwn(args, key)) ? args : null;
}

export function registerTools(tools: Tool[]) {
  if (typeof window === "undefined" || window.top !== window) return;
  const manager = (window as Window & { toolManager?: Registry }).toolManager;
  const context = (document as Document & { modelContext?: Registry }).modelContext;
  const registry =
    typeof manager?.registerTool === "function"
      ? manager
      : typeof context?.registerTool === "function"
        ? context
        : (navigator as Navigator & { modelContext?: Registry }).modelContext;
  if (typeof registry?.registerTool !== "function") return;

  const controller = new AbortController();
  const { signal } = controller;
  for (const tool of tools) {
    const { name, description, properties = {}, required = [] } = tool;
    const metadata = {
      description,
      inputSchema: { type: "object", properties, required, additionalProperties: false },
      outputSchema: { type: "object" },
      annotations: { readOnlyHint: !!tool.readOnly, untrustedContentHint: true },
    };
    async function execute(input: unknown) {
      if (signal.aborted) return { error: "This tool is no longer active." };
      const args = parse(input, properties, required);
      if (!args) return { error: "Invalid tool arguments. Check the input schema." };
      try {
        return await tool.run(args);
      } catch {
        return { error: "Action unavailable. Check the current page and session." };
      }
    }

    try {
      const result = registry.registerTool(
        {
          name,
          execute,
          ...(registry === manager ? { naturalLanguageProperties: metadata } : metadata),
        },
        { signal },
      );
      // Older implementations remove tools by name instead of observing the signal.
      if (registry.unregisterTool) {
        signal.addEventListener(
          "abort",
          () => {
            try {
              registry.unregisterTool?.(name);
            } catch {
              /* Already removed by signal. */
            }
          },
          { once: true },
        );
      }
      void result?.catch(() => {
        /* Registration can be denied by browser policy. */
      });
    } catch {
      // An incompatible or disabled browser API must never break the console.
    }
  }
  return () => controller.abort();
}

export function snapshot(name: string, description: string, read: () => object): Tool {
  return { name, description, readOnly: true, run: read };
}
