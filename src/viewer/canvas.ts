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
 * The fixed-pane viewport.
 *
 * `vw`, `vh` and every `@media` query resolve against the browsing
 * context's viewport, not against a sized div. A fixed-pane story is
 * reviewed at a chosen width, so the pane is a same-origin iframe: its
 * width is a real viewport and the story's own responsive rules evaluate
 * at that width instead of the outer browser window's.
 *
 * The frame document is written and mounted synchronously. In real
 * Chrome an appended `about:blank` frame exposes its `contentDocument`
 * synchronously (same origin) and keeps that document identity, so the
 * stage can be mounted before any load event; no second story runtime
 * and no network URL are involved. Environments without a same-origin
 * document cannot provide a truthful viewport, so mounting fails explicitly
 * rather than pretending an outer-document div is one.
 */
function mountFixedPaneStage(wrapper: HTMLElement, width: number): {
  frame: HTMLIFrameElement;
  setWidth(width: number): void;
  remove(): void;
} {
  const frame = document.createElement("iframe");
  frame.className = "sv-viewport";
  frame.dataset.storyViewport = "";
  frame.setAttribute("width", String(width));
  frame.setAttribute("height", "100%");
  frame.setAttribute("title", "Story viewport");
  frame.setAttribute("scrolling", "no");
  frame.setAttribute("srcdoc", "<!doctype html><html><head><base href=\"/\"></head><body><div data-story-stage class=\"sv-story-stage\"></div></body></html>");
  wrapper.append(frame);
  return {
    frame,
    setWidth: (nextWidth) => frame.setAttribute("width", String(nextWidth)),
    remove: () => frame.remove(),
  };
}

/**
 * Mount a story onto a fresh canvas.
 *
 * The container is emptied first, so a previous story never shares the
 * stage. The returned mount splits ownership: `handle` is the story,
 * `disposeMechanics` is the chrome around it. Disposing the handle
 * disposes the story exactly once and removes the fixed-pane viewport
 * the story lived in.
 */
export function mountStoryCanvas(
  container: HTMLElement,
  story: StoryModule,
  context: StoryContext,
  layout: LayoutController,
  prepareViewport?: (document: Document) => void,
): CanvasMount {
  container.replaceChildren();
  const presentation = presentationFor(story);

  const wrapper = document.createElement("section");
  wrapper.dataset.storyViewerPresentation = presentation;
  wrapper.className = `sv-presentation sv-presentation-${presentation}`;
  if (presentation === "fixed-pane") {
    wrapper.style.width = `${layout.snapshot().canvasWidth}px`;
  }

  const lifecycle = createChromeLifecycle();
  try {
    let stage: HTMLElement | undefined;
    let setWidth: ((width: number) => void) | undefined;
    let removeStage: (() => void) | undefined;
    let mountReady: (() => void) | undefined;
    if (presentation === "fixed-pane") {
      container.append(wrapper);
      const viewport = mountFixedPaneStage(wrapper, layout.snapshot().canvasWidth);
      setWidth = viewport.setWidth;
      removeStage = viewport.remove;
      lifecycle.own(viewport.remove);
      mountReady = () => {
        const doc = viewport.frame.contentDocument;
        const readyStage = doc?.querySelector<HTMLElement>("[data-story-stage]");
        if (!doc?.body || !readyStage) return;
        const base = doc.createElement("base");
        base.href = document.baseURI;
        doc.head.replaceChildren(base);
        stage = readyStage;
      };
    } else {
      stage = document.createElement("div");
      stage.dataset.storyStage = "";
      stage.className = "sv-story-stage";
      wrapper.append(stage);
    }

    if (presentation === "fixed-pane") {
      lifecycle.own(layout.subscribe(({ canvasWidth }) => {
        wrapper.style.width = `${canvasWidth}px`;
        setWidth?.(canvasWidth);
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
    if (presentation !== "fixed-pane") container.append(wrapper);

    let storyHandle: StoryHandle | undefined;
    let disposed = false;
    let latestContext = context;
    const mountStory = (): StoryHandle => {
      if (!stage) throw new Error("StoryViewer story stage is not ready");
      if (stage.ownerDocument !== document) prepareViewport?.(stage.ownerDocument);
      return mountArrowStory({ root: stage, story, context: latestContext });
    };
    if (presentation === "fixed-pane") {
      const ready = mountReady;
      if (!ready) throw new Error("StoryViewer viewport readiness is not wired");
      mountReady = () => {
        ready();
        if (disposed || storyHandle || !stage) return;
        if (stage.ownerDocument !== document) prepareViewport?.(stage.ownerDocument);
        storyHandle = mountArrowStory({ root: stage, story, context: latestContext });
        wrapper.dataset.storyReady = "true";
      };
      // The frame owns the document; the lifecycle owns the late-mount guard.
      const frame = wrapper.querySelector("iframe");
      frame?.addEventListener("load", mountReady, { signal: lifecycle.signal });
      if (stage) mountReady();
    } else {
      storyHandle = mountStory();
      wrapper.dataset.storyReady = "true";
    }
    return {
      handle: {
        update(next: StoryContext): void {
          latestContext = next;
          if (!disposed) storyHandle?.update(next);
        },
        dispose(): void {
          if (disposed) return;
          disposed = true;
          storyHandle?.dispose();
          removeStage?.();
        },
      },
      disposeMechanics: () => {
        disposed = true;
        storyHandle?.dispose();
        lifecycle.dispose();
      },
    };
  } catch (error) {
    const diagnostic = document.createElement("div");
    diagnostic.className = "sv-story-stage";
    wrapper.append(diagnostic);
    if (!wrapper.isConnected) container.append(wrapper);
    renderDiagnostic(diagnostic, error);
    return { disposeMechanics: () => lifecycle.dispose() };
  }
}
