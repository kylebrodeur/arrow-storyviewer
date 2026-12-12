/**
 * The story canvas.
 *
 * A story replaces the canvas rather than sharing it, and the chrome
 * mechanics around it (the resize handle) are owned separately from the
 * story itself. A story that throws becomes an inline diagnostic: the
 * story viewer survives a broken story, so the rest of the catalog stays
 * reviewable. (This deliberately diverges from a per-variant check,
 * where a throwing variant should hard-fail.)
 */

import type {
  StoryContext,
  StoryHandle,
  StoryModule,
  StoryPresentation,
} from "../story-types.js";
import { mountArrowStory } from "../story.js";
import { bindHorizontalResize } from "../shell/chrome.js";
import { createChromeLifecycle } from "../shell/lifecycle.js";
import type { LayoutController } from "../shell/layout.js";

export interface CanvasMount {
  handle?: StoryHandle;
  disposeMechanics(): void;
}

/**
 * How a story sits on the canvas.
 *
 * The descriptor decides; when it does not, a view fills a readable pane
 * and a component sits centred on the canvas.
 */
export function presentationFor(story: StoryModule): StoryPresentation {
  return (
    story.descriptor.presentation ??
    (story.descriptor.kind === "view" ? "fixed-pane" : "component")
  );
}

function renderDiagnostic(stage: HTMLElement, error: unknown): void {
  const diagnostic = document.createElement("div");
  diagnostic.dataset.storyViewerCanvasDiagnostic = "";
  diagnostic.className = "sv-canvas-diagnostic";
  diagnostic.textContent = `Story failed to render: ${
    error instanceof Error ? error.message : "Unknown error"
  }`;
  stage.replaceChildren(diagnostic);
}

/**
 * Mount a story onto a fresh canvas.
 *
 * The container is emptied first, so a previous story never shares the
 * stage. The returned mount splits ownership: `handle` is the story,
 * `disposeMechanics` is the chrome around it.
 */
export function mountStoryCanvas(
  container: HTMLElement,
  story: StoryModule,
  context: StoryContext,
  layout: LayoutController,
): CanvasMount {
  container.replaceChildren();
  const presentation = presentationFor(story);

  const wrapper = document.createElement("section");
  wrapper.dataset.storyViewerPresentation = presentation;
  wrapper.className = `sv-presentation sv-presentation-${presentation}`;
  if (presentation === "fixed-pane") {
    wrapper.style.width = `${layout.snapshot().canvasWidth}px`;
  }

  const stage = document.createElement("div");
  stage.dataset.storyStage = "";
  stage.className = "sv-story-stage";
  wrapper.append(stage);

  const lifecycle = createChromeLifecycle();
  if (presentation === "fixed-pane") {
    lifecycle.own(layout.subscribe(({ canvasWidth }) => {
      wrapper.style.width = `${canvasWidth}px`;
    }));
    const resize = document.createElement("div");
    resize.dataset.storyViewerResize = "canvas";
    resize.className = "sv-resize-handle sv-canvas-resize-handle";
    resize.setAttribute("aria-hidden", "true");
    bindHorizontalResize({
      lifecycle,
      handle: resize,
      currentWidth: () => layout.snapshot().canvasWidth,
      setWidth: (width) => layout.setCanvasWidth(width),
    });
    wrapper.append(resize);
  }
  container.append(wrapper);

  try {
    return {
      handle: mountArrowStory({ root: stage, story, context }),
      disposeMechanics: () => lifecycle.dispose(),
    };
  } catch (error) {
    renderDiagnostic(stage, error);
    return { disposeMechanics: () => lifecycle.dispose() };
  }
}
