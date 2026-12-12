/**
 * arrow-storyviewer: the generic Arrow story and view review surface.
 *
 * Discovery, canonical routes, canvas, responsive layout, consumer render
 * slots, and lifecycle live here. This is not an execution sandbox.
 *
 *   import { discoverStories, startStoryViewer } from "arrow-storyviewer";
 */

export {
  validateStoryDescriptor,
  validateStoryModule,
  type Diagnostic,
  type JsonValue,
  type StoryChild,
  type StoryContext,
  type StoryDescriptor,
  type StoryDescriptorKind,
  type StoryFixture,
  type StoryHandle,
  type StoryModule,
  type StoryPresentation,
  type StoryStatus,
  type StoryVariantMeta,
} from "./story-types.js";

export {
  mountArrowStory,
  ownStoryHandle,
  type MountArrowStoryInput,
} from "./story.js";

export {
  descriptorSlugs,
  discoverStories,
  hrefForStory,
  mountStoryCanvas,
  presentationFor,
  resolveStoryRoute,
  routeHasDetails,
  storyForId,
  type CanvasMount,
  type StoryViewerRoute,
  type ResolveStoryRouteOptions,
  type StoryIndex,
  type StoryRef,
  type StorySelection,
  type StorySource,
} from "./viewer/index.js";

export {
  bindHorizontalResize,
  createChromeLifecycle,
  createLayoutController,
  fallbackStorage,
  startStoryViewer,
  WIDTH_PRESETS,
  type ChromeLifecycle,
  type CreateLayoutControllerOptions,
  type HorizontalResizeInput,
  type StoryViewerHandle,
  type LayoutController,
  type LayoutSnapshot,
  type RenderContext,
  type RenderRegion,
  type RenderResult,
  type RenderUnit,
  type StartStoryViewerOptions,
} from "./shell/index.js";

