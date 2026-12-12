/**
 * The viewer surface: discovery, routes and the canvas.
 */

export {
  descriptorSlugs,
  discoverStories,
  type StoryIndex,
  type StorySource,
} from "./discovery.js";
export {
  hrefForStory,
  resolveStoryRoute,
  routeHasDetails,
  storyForId,
  type StoryViewerRoute,
  type ResolveStoryRouteOptions,
  type StoryRef,
  type StorySelection,
} from "./routes.js";
export {
  mountStoryCanvas,
  presentationFor,
  type CanvasMount,
} from "./canvas.js";
