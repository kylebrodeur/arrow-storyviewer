import { afterEach, describe, expect, it } from "vitest";

import type {
  StoryContext,
  StoryDescriptor,
  StoryHandle,
  StoryModule,
} from "../src/index.js";
import {
  createLayoutController,
  mountStoryCanvas,
  presentationFor,
} from "../src/index.js";

function story(
  descriptor: StoryDescriptor,
  mount?: (root: Element, context: StoryContext) => StoryHandle,
): StoryModule {
  return {
    descriptor,
    mount:
      mount ??
      ((_root: Element, _context: StoryContext): StoryHandle => ({
        update: () => undefined,
        dispose: () => undefined,
      })),
  };
}

function layout(canvasWidth = 500) {
  return createLayoutController({ storageKey: "arrow-storyviewer:test", canvasWidth });
}

afterEach(() => {
  document.body.replaceChildren();
  document.body.style.userSelect = "";
});

describe("presentationFor", () => {
  it("derives the presentation from the story kind and honors an explicit one", () => {
    expect(
      presentationFor(story({ id: "c", title: "C", kind: "component" })),
    ).toBe("component");
    expect(presentationFor(story({ id: "v", title: "V", kind: "view" }))).toBe(
      "fixed-pane",
    );
    expect(
      presentationFor(
        story({ id: "f", title: "F", kind: "view", presentation: "fill" }),
      ),
    ).toBe("fill");
  });
});

describe("mountStoryCanvas", () => {
  it("replaces the container content first and wraps the stage per presentation mode", () => {
    for (const [presentation, expected] of [
      ["component", "component"],
      ["fixed-pane", "fixed-pane"],
      ["fill", "fill"],
    ] as const) {
      const container = document.createElement("div");
      container.append(document.createElement("i"));
      const descriptor: StoryDescriptor =
        presentation === "fill"
          ? { id: "s", title: "S", kind: "view", presentation }
          : presentation === "fixed-pane"
            ? { id: "s", title: "S", kind: "view" }
            : { id: "s", title: "S", kind: "component" };
      mountStoryCanvas(container, story(descriptor), {}, layout());

      expect(container.querySelector("i")).toBeNull();
      const wrapper = container.querySelector("section");
      expect(wrapper?.dataset.storyViewerPresentation).toBe(expected);
      expect(wrapper?.querySelector("div[data-story-stage]")).not.toBeNull();
    }
  });

  it("attaches a resize handle and the snapshot width only for fixed-pane", () => {
    const container = document.createElement("div");
    document.body.append(container);
    mountStoryCanvas(
      container,
      story({ id: "v", title: "V", kind: "view" }),
      {},
      layout(640),
    );

    const wrapper = container.querySelector("section");
    expect(wrapper?.style.width).toBe("640px");
    expect(container.querySelector('[data-story-viewer-resize="canvas"]')).not.toBeNull();

    const plain = document.createElement("div");
    mountStoryCanvas(
      plain,
      story({ id: "c", title: "C", kind: "component" }),
      {},
      layout(640),
    );
    expect(plain.querySelector('[data-story-viewer-resize="canvas"]')).toBeNull();
  });

  it("follows shared layout changes and unsubscribes with the canvas mechanics", () => {
    const container = document.createElement("div");
    const controller = layout(480);
    const mounted = mountStoryCanvas(
      container,
      story({ id: "v", title: "V", kind: "view" }),
      {},
      controller,
    );
    const wrapper = container.querySelector("section");

    controller.setCanvasWidth(640);
    expect(wrapper?.style.width).toBe("640px");

    mounted.disposeMechanics();
    controller.setCanvasWidth(800);
    expect(wrapper?.style.width).toBe("640px");
    controller.dispose();
  });

  it("renders an inline diagnostic node instead of failing when the story throws", () => {
    const container = document.createElement("div");
    const mounted = mountStoryCanvas(
      container,
      story({ id: "boom", title: "Boom", kind: "component" }, () => {
        throw new Error("boom");
      }),
      {},
      layout(),
    );

    expect(mounted.handle).toBeUndefined();
    const diagnostic = container.querySelector("[data-story-viewer-canvas-diagnostic]");
    expect(diagnostic?.textContent).toBe("Story failed to render: boom");
    expect(() => mounted.disposeMechanics()).not.toThrow();
  });

  it("splits story disposal from chrome mechanics disposal", () => {
    let disposed = 0;
    const container = document.createElement("div");
    document.body.append(container);
    const mounted = mountStoryCanvas(
      container,
      story({ id: "v", title: "V", kind: "view" }, (): StoryHandle => ({
        update: () => undefined,
        dispose: () => {
          disposed += 1;
        },
      })),
      {},
      layout(),
    );
    const resize = container.querySelector<HTMLElement>(
      '[data-story-viewer-resize="canvas"]',
    );
    expect(resize).not.toBeNull();

    mounted.handle?.dispose();
    expect(disposed).toBe(1);

    resize?.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true, clientX: 100 }),
    );
    expect(document.body.style.userSelect).toBe("none");
    document.dispatchEvent(new MouseEvent("mouseup"));
    expect(document.body.style.userSelect).toBe("");

    mounted.disposeMechanics();
    expect(disposed).toBe(1);
    resize?.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true, clientX: 100 }),
    );
    expect(document.body.style.userSelect).toBe("");
  });
});
