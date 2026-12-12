import { describe, expect, it } from "vitest";

import type {
  StoryViewerRoute,
  StoryContext,
  StoryDescriptor,
  StoryHandle,
  StoryIndex,
  StoryModule,
} from "../src/index.js";
import {
  descriptorSlugs,
  hrefForStory,
  resolveStoryRoute,
  routeHasDetails,
  storyForId,
} from "../src/index.js";

function story(descriptor: StoryDescriptor): StoryModule {
  return {
    descriptor,
    mount: (_root: Element, _context: StoryContext): StoryHandle => ({
      update: () => undefined,
      dispose: () => undefined,
    }),
  };
}

const index: StoryIndex = {
  diagnostics: [],
  stories: [
    story({
      id: "store/card",
      title: "Store Card",
      kind: "component",
      variants: [{ id: "big", label: "Big" }],
      fixtures: [{ id: "base", label: "Base" }],
      children: [{ slug: "settings/panel" }],
    }),
    story({ id: "settings/panel", title: "Settings", kind: "view" }),
  ],
};

function href(route: StoryViewerRoute): string {
  if (route.kind !== "story") {
    throw new Error(`expected a story route, got ${route.kind}`);
  }
  return hrefForStory(
    {
      kind: route.catalog === "views" ? "view" : "component",
      storyId: route.storyId,
    },
    { variant: route.variant, fixture: route.fixture },
  );
}

describe("resolveStoryRoute", () => {
  it("resolves the index route", () => {
    expect(resolveStoryRoute("/", "", index)).toEqual({ kind: "index" });
  });

  it("resolves canonical story paths with entity identity", () => {
    expect(resolveStoryRoute("/components/store%2Fcard", "", index)).toEqual({
      kind: "story",
      storyId: "store/card",
      catalog: "components",
    });
    expect(resolveStoryRoute("/views/settings%2Fpanel", "", index)).toEqual({
      kind: "story",
      storyId: "settings/panel",
      catalog: "views",
    });
    expect(resolveStoryRoute("/components/store%2Fcard/", "", index)).toEqual({
      kind: "story",
      storyId: "store/card",
      catalog: "components",
    });
  });

  it("drops invalid query selections while keeping valid ones and round-trips through hrefForStory", () => {
    const partial = resolveStoryRoute(
      "/components/store%2Fcard",
      "?variant=nope&fixture=base",
      index,
    );
    expect(partial).toEqual({
      kind: "story",
      storyId: "store/card",
      catalog: "components",
      fixture: "base",
    });
    expect(href(partial)).toBe("/components/store%2Fcard?fixture=base");

    const full = resolveStoryRoute(
      "/components/store%2Fcard",
      "?variant=big&fixture=base",
      index,
    );
    expect(full).toEqual({
      kind: "story",
      storyId: "store/card",
      catalog: "components",
      variant: "big",
      fixture: "base",
    });
    expect(href(full)).toBe(
      "/components/store%2Fcard?variant=big&fixture=base",
    );
    const roundTrip = new URL(href(full), "http://story-viewer.test");
    expect(
      resolveStoryRoute(roundTrip.pathname, roundTrip.search, index),
    ).toEqual(full);
  });

  it("returns an explicit not-found result for an unknown story id", () => {
    expect(resolveStoryRoute("/components/ghost", "", index)).toEqual({
      kind: "not-found",
      path: "/components/ghost",
    });
  });

  it("validates reference page ids against the caller's list", () => {
    expect(
      resolveStoryRoute("/r/tokens", "", index, {
        referencePageIds: ["tokens", "icons"],
      }),
    ).toEqual({ kind: "reference", pageId: "tokens" });
    expect(resolveStoryRoute("/r/icons", "", index)).toEqual({
      kind: "not-found",
      path: "/r/icons",
    });
    expect(
      resolveStoryRoute("/r/ghost", "", index, {
        referencePageIds: ["tokens"],
      }),
    ).toEqual({ kind: "not-found", path: "/r/ghost" });
  });
});

describe("hrefForStory", () => {
  it("writes canonical encoded paths with only valid selections", () => {
    expect(hrefForStory({ kind: "story", storyId: "store/card" })).toBe(
      "/components/store%2Fcard",
    );
    expect(
      hrefForStory({ kind: "view", storyId: "settings/panel" }),
    ).toBe("/views/settings%2Fpanel");
    expect(
      hrefForStory({ kind: "story", storyId: "store/card" }, { variant: "" }),
    ).toBe("/components/store%2Fcard");
    expect(
      hrefForStory(
        { kind: "story", storyId: "store/card" },
        { variant: "big", fixture: "base" },
      ),
    ).toBe("/components/store%2Fcard?variant=big&fixture=base");
  });
});

describe("storyForId", () => {
  it("resolves root story ids and returns undefined for anything else", () => {
    expect(storyForId(index, "settings/panel")?.descriptor.title).toBe(
      "Settings",
    );
    expect(storyForId(index, "ghost")).toBeUndefined();
  });
});

describe("descriptorSlugs", () => {
  it("flattens the descriptor id and its child slugs", () => {
    expect(descriptorSlugs(index.stories[0]!.descriptor)).toEqual([
      "store/card",
      "settings/panel",
    ]);
  });
});

describe("routeHasDetails", () => {
  it("is true only for story routes", () => {
    expect(
      routeHasDetails({ kind: "story", storyId: "store/card" }),
    ).toBe(true);
    expect(routeHasDetails({ kind: "index" })).toBe(false);
    expect(routeHasDetails({ kind: "reference", pageId: "tokens" })).toBe(
      false,
    );
    expect(routeHasDetails({ kind: "not-found", path: "/nope" })).toBe(false);
  });
});
