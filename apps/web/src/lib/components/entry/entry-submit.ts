import { enhance } from "$app/forms";
import { tick } from "svelte";

interface Options {
  busy: (pending: boolean) => void;
  before?: () => boolean;
  failed?: (data: Record<string, unknown> | undefined) => void;
}

// All entry actions redirect on success. Keep drafts local when a submission fails.
export function entrySubmit(node: HTMLFormElement, options: Options) {
  let pending = false;
  return enhance(node, ({ cancel }) => {
    if (pending || options.before?.() === false) {
      cancel();
      return;
    }
    pending = true;
    options.busy(true);
    return async ({ result, update }) => {
      try {
        await update({ reset: false, navigate: false });
        if (result.type === "failure") {
          options.failed?.(result.data);
          await tick();
          node.closest("main")?.querySelector<HTMLElement>('[role="alert"]')?.focus();
        }
      } finally {
        pending = false;
        options.busy(false);
      }
    };
  });
}
