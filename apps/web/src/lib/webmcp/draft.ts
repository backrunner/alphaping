import { field, registerTools } from "./registry.ts";

type Monitor = "machine" | "service";

export function validTarget(value: string) {
  if (!/^https?:\/\//i.test(value) || /[\s?#@\\]/.test(value) || !URL.canParse(value)) return false;
  const url = new URL(value);
  return !!url.hostname && !url.username && !url.password;
}

// Only attach to new-monitor forms. Never collect FormData, submit, or echo field values.
export function monitorDraft(form: HTMLFormElement, initial: Monitor | null) {
  let touched = false;
  function markEdited() {
    touched = true;
    form.dataset.monitorEdited = "";
  }
  form.addEventListener("input", markEdited);
  form.addEventListener("change", markEdited);

  function register(kind: Monitor | null) {
    if (!kind) return;
    const service = kind === "service";
    return registerTools([
      {
        name: "alphaping_draft_" + kind,
        description:
          "Fill an empty " +
          (service ? "HTTP GET service" : "machine") +
          " form for human review. Uses defaults, never submits. Do not supply secrets.",
        properties: {
          name: field("Monitor name", 80, 2),
          description: field("Optional description", 500),
          ...(service
            ? { url: field("HTTP(S) URL without credentials, query or fragment", 2048) }
            : { expectedHost: field("Expected host or IP", 253) }),
        },
        required: service ? ["name", "url"] : ["name"],
        run(args) {
          if (
            touched ||
            !form.isConnected ||
            form.closest("[hidden], [inert]") ||
            form.ariaBusy === "true"
          ) {
            return { error: "An active, untouched form is required." };
          }
          if (service && (!args.url || !validTarget(args.url)))
            return { error: "Invalid service URL." };
          const changes = [];
          for (const [key, value] of Object.entries(args)) {
            const control = form.elements.namedItem(key);
            if (
              !(control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) ||
              control.matches(":disabled") ||
              control.value ||
              (/[\r\n]/.test(value) && control instanceof HTMLInputElement)
            ) {
              return { error: "Cannot fill this form. Check existing fields and input." };
            }
            changes.push({ control, value });
          }
          for (const { control, value } of changes) {
            control.value = value;
            control.dispatchEvent(new Event("input", { bubbles: true }));
          }
          changes[0]?.control.focus();
          return { submitted: false, next: "Ask the user to review and submit the form." };
        },
      },
    ]);
  }
  let cleanup = register(initial);
  return {
    update(kind: Monitor | null) {
      cleanup?.();
      cleanup = register(kind);
    },
    destroy() {
      cleanup?.();
      delete form.dataset.monitorEdited;
      form.removeEventListener("input", markEdited);
      form.removeEventListener("change", markEdited);
    },
  };
}
