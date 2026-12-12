/**
 * Horizontal drag resizing.
 *
 * A drag is a short-lived pair of document listeners with one rule that
 * is easy to forget: text selection is suppressed for the duration of
 * the drag and restored afterwards. Everything the drag installs is
 * bound to the chrome lifecycle, so a disposal mid-drag tears the drag
 * down instead of leaving it running over a dead layout.
 */

import type { ChromeLifecycle } from "./lifecycle.js";

export interface HorizontalResizeInput {
  lifecycle: ChromeLifecycle;
  handle: HTMLElement;
  currentWidth(): number;
  setWidth(width: number): void;
  minWidth?: number;
  direction?: 1 | -1;
  onDragEnd?(): void;
}

/**
 * Bind a mousedown drag that reports horizontal widths.
 *
 * `direction: -1` grows the width as the pointer moves left, for a
 * handle on the left edge of what it resizes.
 */
export function bindHorizontalResize(input: HorizontalResizeInput): void {
  const ownerDocument = input.handle.ownerDocument;
  let removeDrag = (): void => undefined;

  input.lifecycle.own(() => removeDrag());
  input.handle.addEventListener(
    "mousedown",
    (event) => {
      event.preventDefault();
      removeDrag();
      const startX = event.clientX;
      const startWidth = input.currentWidth();
      const previousUserSelect = ownerDocument.body.style.userSelect;
      let active = true;
      const onMove = (move: MouseEvent): void => {
        const direction = input.direction ?? 1;
        const dragged = startWidth + direction * (move.clientX - startX);
        input.setWidth(Math.max(input.minWidth ?? 0, dragged));
      };
      const onUp = (): void => removeDrag();
      removeDrag = () => {
        if (!active) return;
        active = false;
        ownerDocument.removeEventListener("mousemove", onMove);
        ownerDocument.removeEventListener("mouseup", onUp);
        ownerDocument.body.style.userSelect = previousUserSelect;
        input.onDragEnd?.();
        removeDrag = () => undefined;
      };
      ownerDocument.body.style.userSelect = "none";
      ownerDocument.addEventListener("mousemove", onMove);
      ownerDocument.addEventListener("mouseup", onUp);
    },
    { signal: input.lifecycle.signal },
  );
}
