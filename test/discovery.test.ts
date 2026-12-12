import { describe, expect, it } from "vitest";

import type {
  StoryContext,
  StoryDescriptor,
  StoryHandle,
  StoryModule,
  StorySource,
} from "../src/index.js";
import { discoverStories } from "../src/index.js";

function story(descriptor: StoryDescriptor): StoryModule {
  return {
    descriptor,
    mount: (_root: Element, _context: StoryContext): StoryHandle => ({
      update: () => undefined,
      dispose: () => undefined,
    }),
  };
}

function source(
  path: string,
  module: StoryModule | (() => Promise<StoryModule> | StoryModule),
  loaded: string[] = [],
): StorySource {
  return {
    path,
    async load(): Promise<StoryModule> {
      loaded.push(path);
      return typeof module === "function" ? await module() : module;
    },
  };
}

describe("discoverStories", () => {
  it("loads sources in stable path order and returns stories in stable id order", async () => {
    const loaded: string[] = [];
    const index = await discoverStories([
      source(
        "c/stories.ts",
        story({ id: "zeta", title: "Zeta", kind: "component" }),
        loaded,
      ),
      source(
        "a/stories.ts",
        story({ id: "mid", title: "Mid", kind: "component" }),
        loaded,
      ),
      source(
        "b/stories.ts",
        story({ id: "alpha", title: "Alpha", kind: "view" }),
        loaded,
      ),
    ]);

    expect(loaded).toEqual(["a/stories.ts", "b/stories.ts", "c/stories.ts"]);
    expect(index.stories.map((entry) => entry.descriptor.id)).toEqual([
      "alpha",
      "mid",
      "zeta",
    ]);
    expect(index.diagnostics).toEqual([]);
  });

  it("isolates rejected and invalid modules while retaining valid stories", async () => {
    const index = await discoverStories([
      source("bad-load.ts", () => Promise.reject(new Error("load blew up"))),
      source("bad-module.ts", { nope: true } as unknown as StoryModule),
      source("good.ts", story({ id: "good", title: "Good", kind: "component" })),
    ]);

    expect(index.stories.map((entry) => entry.descriptor.id)).toEqual(["good"]);
    expect(
      index.diagnostics.map((entry) => [entry.code, entry.path]),
    ).toEqual([
      ["story-load-failed", "bad-load.ts"],
      ["invalid-story-module", "bad-module.ts"],
    ]);
    expect(
      index.diagnostics.every((entry) => entry.severity === "error"),
    ).toBe(true);
  });

  it("reports duplicate-story-id across root and child slugs", async () => {
    const index = await discoverStories([
      source(
        "group.ts",
        story({
          id: "home",
          title: "Home",
          kind: "view",
          children: [{ slug: "card" }],
        }),
      ),
      source("a-card.ts", story({ id: "card", title: "Card", kind: "component" })),
      source(
        "b-card-copy.ts",
        story({ id: "card", title: "Card again", kind: "component" }),
      ),
    ]);

    const duplicates = index.diagnostics.filter(
      (entry) => entry.code === "duplicate-story-id",
    );
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0]?.path).toBe("b-card-copy.ts");
    expect(duplicates[0]?.details).toEqual({ storyId: "card" });
  });

  it("validates variant, fixture and status metadata through validateStoryModule", async () => {
    const index = await discoverStories([
      source(
        "bad-variant.ts",
        story({
          id: "v",
          title: "V",
          kind: "component",
          variants: [{ id: "", label: "Empty id" }],
        }),
      ),
      source(
        "bad-fixture.ts",
        story({
          id: "f",
          title: "F",
          kind: "component",
          fixtures: [{ id: "base", label: "" }],
        }),
      ),
      source(
        "bad-status.ts",
        story({
          id: "s",
          title: "S",
          kind: "component",
          status: "ready" as never,
        }),
      ),
    ]);

    expect(index.stories).toEqual([]);
    expect(index.diagnostics.map((entry) => entry.code)).toEqual([
      "invalid-story-module",
      "invalid-story-module",
      "invalid-story-module",
    ]);
  });
});
