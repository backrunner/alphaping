import { enhance } from "$app/forms";

// Let Kit handle action results and redirects, keeping the draft in place on validation errors.
export function saveForm(
  node: HTMLFormElement,
  options: boolean | { onSuccess: () => void } = false,
) {
  return enhance(node, ({ cancel, submitter }) => {
    if (node.ariaBusy === "true") {
      cancel();
      return;
    }
    node.ariaBusy = "true";
    const button = submitter instanceof HTMLButtonElement ? submitter : null;
    if (button) button.disabled = true;
    return async ({ update, result }) => {
      try {
        await update({ reset: options === true, navigate: false });
        if (result.type === "success" && typeof options === "object") options.onSuccess();
        if (button) button.disabled = false;
        const feedback = node.isConnected
          ? node.querySelector<HTMLElement>('[role="alert"],[role="status"]')
          : document.querySelector<HTMLElement>("main [data-action-result]");
        if (feedback) {
          feedback.tabIndex = -1;
          feedback.focus({ preventScroll: true });
          feedback.scrollIntoView({ block: "nearest" });
        } else if (result.type === "failure" || result.type === "success")
          button?.focus({ preventScroll: true });
      } finally {
        node.removeAttribute("aria-busy");
        if (button) button.disabled = false;
      }
    };
  });
}
