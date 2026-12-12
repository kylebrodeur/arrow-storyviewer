/**
 * Story route resolution.
 *
 * A story has one canonical URL and one identity: its descriptor kind
 * and its id. The URL shape encodes both, a selection in the query is
 * validated against the descriptor before it is honoured, and anything
 * else resolves to an explicit not-found rather than a guess.
 */

import type { StoryDescriptor, StoryDescriptorKind, StoryModule } from "../story-types.js";
import type { StoryIndex } from "./discovery.js";
import { descriptorSlugs } from "./discovery.js";

export { descriptorSlugs };

export type StoryViewerRoute =
  | {
      kind: "story";
      storyId: string;
      catalog: "components" | "views";
      variant?: string;
      fixture?: string;
    }
  | { kind: "reference"; pageId: string }
  | { kind: "index" }
  | { kind: "not-found"; path: string };

export interface StorySelection {
  variant?: string;
  fixture?: string;
}

export interface ResolveStoryRouteOptions {
  referencePageIds?: readonly string[];
}

/** A story reference: the entity identity a canonical href is built from. */
export interface StoryRef {
  kind: StoryDescriptorKind;
  storyId: string;
}

/**
 * A story route carries the details frame. Nothing else does.
 */
export function routeHasDetails(route: StoryViewerRoute): boolean {
  return route.kind === "story";
}

function selectionValue(
  search: string,
  name: "variant" | "fixture",
): string | undefined {
  const value = new URLSearchParams(search).get(name)?.trim();
  return value ? value : undefined;
}

function decodeStoryId(segment: string): string | undefined {
  try {
    const decoded = decodeURIComponent(segment);
    return decoded.length > 0 ? decoded : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The story with this id.
 *
 * Child slugs are references into this same list, so ids resolve here
 * directly: a child story is its own discovered module.
 */
export function storyForId(
  index: StoryIndex,
  storyId: string,
): StoryModule | undefined {
  return index.stories.find((story) => story.descriptor.id === storyId);
}

function selectedVariant(descriptor: StoryDescriptor, search: string): string | undefined {
  const variant = selectionValue(search, "variant");
  return variant &&
    descriptor.variants?.some((candidate) => candidate.id === variant)
    ? variant
    : undefined;
}

function selectedFixture(descriptor: StoryDescriptor, search: string): string | undefined {
  const fixture = selectionValue(search, "fixture");
  return fixture &&
    descriptor.fixtures?.some((candidate) => candidate.id === fixture)
    ? fixture
    : undefined;
}

/**
 * Resolve a path and query against the discovered stories.
 *
 * `/` is the index, `/components/:id` and `/views/:id` are stories and
 * must agree with the story's kind, `/r/:pageId` is a reference page the
 * caller declared. An unknown `?variant` or `?fixture` is dropped rather
 * than failing the route: the selection is a refinement of a page that
 * exists.
 */
export function resolveStoryRoute(
  pathname: string,
  search: string,
  index: StoryIndex,
  options: ResolveStoryRouteOptions = {},
): StoryViewerRoute {
  const path = pathname.replace(/\/+$/, "") || "/";

  if (path === "/") return { kind: "index" };

  const reference = /^\/r\/([^/]+)$/.exec(path);
  if (reference) {
    const pageId = reference[1] ? decodeStoryId(reference[1]) : undefined;
    if (pageId && options.referencePageIds?.includes(pageId)) {
      return { kind: "reference", pageId };
    }
    return { kind: "not-found", path };
  }

  const story = /^\/(components|views)\/([^/]+)$/.exec(path);
  if (!story) return { kind: "not-found", path };
  const catalog = story[1] === "views" ? "views" : "components";
  const storyId = story[2] ? decodeStoryId(story[2]) : undefined;
  const module = storyId ? storyForId(index, storyId) : undefined;
  if (!module) return { kind: "not-found", path };
  const expectedKind: StoryDescriptorKind =
    catalog === "views" ? "view" : "component";
  if (module.descriptor.kind !== expectedKind) {
    return { kind: "not-found", path };
  }

  return {
    kind: "story",
    storyId: module.descriptor.id,
    catalog,
    variant: selectedVariant(module.descriptor, search),
    fixture: selectedFixture(module.descriptor, search),
  };
}

/**
 * The canonical href for a story reference.
 *
 * Only non-empty selections are appended; validation against the
 * descriptor happens at resolution, so a canonical href always resolves
 * back to the same route.
 */
export function hrefForStory(
  story: StoryRef,
  selection: StorySelection = {},
): string {
  const catalog = story.kind === "view" ? "views" : "components";
  const base = `/${catalog}/${encodeURIComponent(story.storyId)}`;
  const search = new URLSearchParams();
  if (selection.variant) {
    search.set("variant", selection.variant);
  }
  if (selection.fixture) {
    search.set("fixture", selection.fixture);
  }
  const query = search.toString();
  return query ? `${base}?${query}` : base;
}
