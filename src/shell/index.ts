/**
 * The story viewer shell surface: lifecycle, resize, layout and the story viewer itself.
 */

export {
  createChromeLifecycle,
  type ChromeLifecycle,
} from "./lifecycle.js";
export {
  bindHorizontalResize,
  type HorizontalResizeInput,
} from "./chrome.js";
export {
  createLayoutController,
  fallbackStorage,
  WIDTH_PRESETS,
  type CreateLayoutControllerOptions,
  type LayoutController,
  type LayoutSnapshot,
} from "./layout.js";
export {
  startStoryViewer,
  type StoryViewerHandle,
  type RenderContext,
  type RenderRegion,
  type RenderResult,
  type RenderUnit,
  type StartStoryViewerOptions,
} from "./story-viewer.js";
