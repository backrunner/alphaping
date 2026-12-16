// Keep cross-field errors in the browser's validation and focus flow.
export function validity(input: HTMLInputElement, message: string) {
  function update(next: string) {
    input.setCustomValidity(next);
  }
  update(message);
  return { update };
}
