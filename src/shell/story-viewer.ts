/**
 * The generic StoryViewer shell.
 *
 * One shell, one canvas, one catalog region and one details region. The
 * story viewer owns the story replacement discipline: dispose the previous story
 * before mounting the next, count the disposals where a test can see
 * them, and never let an async render from an abandoned route touch the
 * DOM. Everything that differs between projects is a seam (routes,
 * catalog, details and non-story route rendering), never a branch here.
 */

import type { StoryHandle, StoryModule } from "../story-types.js";
import type { StoryIndex } from "../viewer/discovery.js";
import {
  mountStoryCanvas,
  type CanvasMount,
} from "../viewer/canvas.js";
import {
  resolveStoryRoute,
  storyForId,
  type StoryViewerRoute,
} from "../viewer/routes.js";
import { createChromeLifecycle } from "./lifecycle.js";
import {
  createLayoutController,
  type LayoutController,
} from "./layout.js";

export type RenderResult = void | (() => void) | Promise<void | (() => void)>;

export interface RenderRegion {
  readonly catalog: HTMLElement;
  readonly canvas: HTMLElement;
  readonly details: HTMLElement;
}

export interface RenderContext {
  readonly route: StoryViewerRoute;
  /** The package-owned canvas layout, shared with consumer chrome. */
  readonly layout: LayoutController;
  /** Whether the render this context belongs to is still the current one. */
  isCurrent(): boolean;
}

export type RenderUnit = (
  region: RenderRegion,
  context: RenderContext,
) => RenderResult;

export interface StartStoryViewerOptions {
  root: HTMLElement;
  index: StoryIndex;
  url: URL;
  storageKey?: string;
  /** Consumer-owned route kinds, consulted before the story routes. */
  routes?(pathname: string, search: string): StoryViewerRoute | undefined;
  renderCatalog?: RenderUnit;
  renderDetails?: RenderUnit;
  /** Maps a canonical story viewer href into the host document's URL shape. */
  formatLink?(href: string): string;
  /** Renders a non-story route into the canvas region. */
  renderRoute?: RenderUnit;
  /** Resets transient canvas sizing when a new story route is selected. */
  prepareStory?(story: StoryModule, layout: LayoutController): void;
  /** Adds consumer-owned styles and document setup before a fixed-pane story mounts. */
  prepareViewport?(document: Document): void;
}

export interface StoryViewerHandle {
  dispose(): void;
}

type UnitSlot = "catalog" | "details" | "route";

interface StoryViewerParts extends RenderRegion {
  shell: HTMLElement;
}

function buildShell(root: HTMLElement): StoryViewerParts {
  root.replaceChildren();
  const shell = document.createElement("div");
  shell.dataset.storyViewerShell = "";
  const catalog = document.createElement("aside");
  catalog.dataset.storyViewerCatalog = "";
  const canvas = document.createElement("main");
  canvas.dataset.storyViewerCanvas = "";
  const details = document.createElement("aside");
  details.dataset.storyViewerDetails = "";
  shell.append(catalog, details, canvas);
  root.append(shell);
  return { catalog, canvas, details, shell };
}

/**
 * Start the story viewer against one root.
 *
 * The returned handle tears the whole story viewer down in one ordered cascade:
 * listeners, layout, canvas mechanics, story, then the shell.
 */
export function startStoryViewer(options: StartStoryViewerOptions): StoryViewerHandle {
  const lifecycle = createChromeLifecycle();
  const parts = buildShell(options.root);
  const layout: LayoutController = createLayoutController({
    storageKey: options.storageKey ?? "arrow-storyviewer:layout",
  });
  lifecycle.own(() => layout.dispose());

  let disposed = false;
  let disposeCount = 0;
  let renderSequence = 0;
  options.root.setAttribute("data-dispose-count", "0");

  let storyHandle: StoryHandle | undefined;
  let canvasMount: CanvasMount | undefined;
  const units: Record<UnitSlot, () => void> = {
    catalog: () => undefined,
    details: () => undefined,
    route: () => undefined,
  };

  const adoptUnit = (
    slot: UnitSlot,
    result: RenderResult,
    sequence: number,
  ): void => {
    if (!(result instanceof Promise)) {
      if (typeof result === "function") units[slot] = result;
      return;
    }
    void result.then((resolved) => {
      if (typeof resolved !== "function") return;
      if (sequence === renderSequence && !disposed) {
        units[slot] = resolved;
      } else {
        resolved();
      }
    });
  };

  const renderUnit = (
    slot: UnitSlot,
    unit: RenderUnit | undefined,
    context: RenderContext,
    sequence: number,
  ): void => {
    units[slot]();
    units[slot] = () => undefined;
    if (unit) adoptUnit(slot, unit(parts, context), sequence);
  };

  const disposeStory = (): void => {
    if (!storyHandle) return;
    storyHandle.dispose();
    storyHandle = undefined;
    disposeCount += 1;
    options.root.setAttribute("data-dispose-count", String(disposeCount));
    canvasMount?.disposeMechanics();
    canvasMount = undefined;
    parts.canvas.replaceChildren();
  };

  const replaceStory = (
    next: StoryModule | undefined,
    storyRoute: StoryViewerRoute,
  ): void => {
    disposeStory();
    if (!next || storyRoute.kind !== "story") return;
    canvasMount = mountStoryCanvas(
      parts.canvas,
      next,
      {
        storyId: storyRoute.storyId,
        variant: storyRoute.variant,
        fixture: storyRoute.fixture,
      },
      layout,
      options.prepareViewport,
    );
    storyHandle = canvasMount.handle;
  };

  const render = (url: URL): void => {
    const sequence = ++renderSequence;
    const isCurrent = (): boolean => sequence === renderSequence && !disposed;
    const context: RenderContext = {
      route:
        options.routes?.(url.pathname, url.search) ??
        resolveStoryRoute(url.pathname, url.search, options.index),
      isCurrent,
      layout,
    };
    const { route } = context;

    renderUnit("catalog", options.renderCatalog, context, sequence);
    renderUnit("details", options.renderDetails, context, sequence);

    const story =
      route.kind === "story" ? storyForId(options.index, route.storyId) : undefined;
    if (story) {
      options.prepareStory?.(story, layout);
      renderUnit("route", undefined, context, sequence);
      replaceStory(story, route);
    } else {
      replaceStory(undefined, route);
      renderUnit("route", options.renderRoute, context, sequence);
    }
  };

  const onClick = (event: Event): void => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>("a[data-story-viewer-link]");
    if (!link || !options.root.contains(link)) return;
    const next = new URL(link.href, window.location.href);
    if (next.origin !== window.location.origin) return;
    event.preventDefault();
    const canonical = `${next.pathname}${next.search}${next.hash}`;
    const hostHref = options.formatLink?.(canonical) ?? canonical;
    window.history.pushState(null, "", hostHref);
    render(new URL(hostHref, window.location.href));
  };
  const onPopState = (): void => render(new URL(window.location.href));

  options.root.addEventListener("click", onClick, {
    signal: lifecycle.signal,
  });
  window.addEventListener("popstate", onPopState, {
    signal: lifecycle.signal,
  });
  render(options.url);

  return {
    dispose(): void {
      if (disposed) return;
      disposed = true;
      renderSequence += 1;
      lifecycle.dispose();
      canvasMount?.disposeMechanics();
      canvasMount = undefined;
      if (storyHandle) {
        storyHandle.dispose();
        storyHandle = undefined;
        disposeCount += 1;
        options.root.setAttribute("data-dispose-count", String(disposeCount));
      }
      parts.canvas.replaceChildren();
      units.details();
      units.route();
      units.catalog();
      options.root.replaceChildren();
    },
  };
}
