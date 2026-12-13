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
function mountViewportStage(wrapper: HTMLElement, width: number, height: number | undefined): {
  frame: HTMLIFrameElement;
  setSize(width: number | undefined, height: number | undefined): void;
  remove(): void;
} {
  const frame = document.createElement("iframe");
  frame.className = "sv-viewport";
  frame.dataset.storyViewport = "";
  frame.setAttribute("width", String(width));
  frame.setAttribute("height", String(height ?? 0));
  frame.style.width = `${width}px`;
  frame.style.height = height === undefined ? "100%" : `${height}px`;
  frame.setAttribute("title", "Story viewport");
  frame.setAttribute("scrolling", "no");
  frame.setAttribute("srcdoc", "<!doctype html><html><head><base href=\"/\"></head><body><div data-story-stage class=\"sv-story-stage\"></div></body></html>");
  wrapper.append(frame);
  return {
    frame,
    setSize: (nextWidth, nextHeight) => {
      if (nextWidth === undefined) {
        frame.style.width = "100%";
        frame.removeAttribute("width");
      } else {
        frame.style.width = `${nextWidth}px`;
        frame.setAttribute("width", String(nextWidth));
      }
      if (nextHeight === undefined) {
        frame.style.height = "100%";
        frame.removeAttribute("height");
      } else {
        frame.style.height = `${nextHeight}px`;
        frame.setAttribute("height", String(nextHeight));
      }
    },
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
  const initial = layout.snapshot();
  const fixedPane = presentation === "fixed-pane";
  const usesViewport = () => {
    const current = layout.snapshot();
    return fixedPane || current.widthFixed || current.heightFixed;
  };
  const applyGeometry = (widthFixed = initial.widthFixed, heightFixed = initial.heightFixed): void => {
    const current = layout.snapshot();
    const selectedWidth = fixedPane || widthFixed;
    wrapper.style.width = selectedWidth ? `${current.canvasWidth}px` : "100%";
    wrapper.style.height = heightFixed ? `${current.canvasHeight}px` : "100%";
  };
  applyGeometry();

  const lifecycle = createChromeLifecycle();
  try {
    let stage: HTMLElement | undefined;
    let setSize: ((width: number | undefined, height: number | undefined) => void) | undefined;
    let removeStage: (() => void) | undefined;
    let mountReady: (() => void) | undefined;
    let frameLoad: (() => void) | undefined;
    let storyHandle: StoryHandle | undefined;
    let disposed = false;
    let latestContext = context;
    let viewportMounted = false;
    const mountViewport = (): void => {
      const current = layout.snapshot();
      const viewport = mountViewportStage(
        wrapper,
        current.canvasWidth,
        current.heightFixed ? current.canvasHeight : undefined,
      );
      if (!fixedPane && !current.widthFixed) viewport.setSize(undefined, current.heightFixed ? current.canvasHeight : undefined);
      setSize = viewport.setSize;
      removeStage = viewport.remove;
      lifecycle.own(viewport.remove);
      mountReady = () => {
        const doc = viewport.frame.contentDocument;
        const readyStage = doc?.querySelector<HTMLElement>("[data-story-stage]");
        if (!doc?.body || !readyStage) return;
        stage = readyStage;
      };
      viewportMounted = true;
      const frame = wrapper.querySelector("iframe");
      if (frame && frameLoad) frame.addEventListener("load", frameLoad, { signal: lifecycle.signal });
    };
    if (usesViewport()) {
      container.append(wrapper);
      mountViewport();
    } else {
      stage = document.createElement("div");
      stage.dataset.storyStage = "";
      stage.className = "sv-story-stage";
      wrapper.append(stage);
      container.append(wrapper);
    }

    lifecycle.own(layout.subscribe(({ canvasWidth, canvasHeight, widthFixed, heightFixed }) => {
      const nextUsesViewport = usesViewport();
      applyGeometry(widthFixed, heightFixed);
      if (nextUsesViewport && !viewportMounted) {
        storyHandle?.dispose();
        storyHandle = undefined;
        delete wrapper.dataset.storyReady;
        stage = undefined;
        wrapper.replaceChildren();
        mountViewport();
        frameLoad?.();
      } else if (!nextUsesViewport && viewportMounted) {
        storyHandle?.dispose();
        storyHandle = undefined;
        delete wrapper.dataset.storyReady;
        removeStage?.();
        removeStage = undefined;
        setSize = undefined;
        mountReady = undefined;
        viewportMounted = false;
        stage = document.createElement("div");
        stage.dataset.storyStage = "";
        stage.className = "sv-story-stage";
        wrapper.append(stage);
        storyHandle = mountStory();
        wrapper.dataset.storyReady = "true";
      } else if (nextUsesViewport) {
        setSize?.(fixedPane || widthFixed ? canvasWidth : undefined, heightFixed ? canvasHeight : undefined);
      }
    }));
    if (fixedPane) {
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

    const mountStory = (): StoryHandle => {
      if (!stage) throw new Error("StoryViewer story stage is not ready");
      if (stage.ownerDocument !== document) prepareViewport?.(stage.ownerDocument);
      return mountArrowStory({ root: stage, story, context: latestContext });
    };
    frameLoad = () => {
      mountReady?.();
      if (disposed || storyHandle || !stage) return;
      if (stage.ownerDocument !== document && !stage.isConnected) return;
      storyHandle = mountStory();
      wrapper.dataset.storyReady = "true";
    };
    if (usesViewport()) {
      const frame = wrapper.querySelector("iframe");
      if (frame && frameLoad) frame.addEventListener("load", frameLoad, { signal: lifecycle.signal });
      if (stage) frameLoad();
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
