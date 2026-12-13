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

function loadViewport(container: HTMLElement): void {
  container.querySelector("iframe")?.dispatchEvent(new Event("load"));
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
      document.body.append(container);
      container.append(document.createElement("i"));
      const descriptor: StoryDescriptor =
        presentation === "fill"
          ? { id: "s", title: "S", kind: "view", presentation }
          : presentation === "fixed-pane"
            ? { id: "s", title: "S", kind: "view" }
            : { id: "s", title: "S", kind: "component" };
      mountStoryCanvas(container, story(descriptor), {}, layout());
      if (presentation === "fixed-pane") loadViewport(container);

      expect(container.querySelector("i")).toBeNull();
      const wrapper = container.querySelector("section");
      expect(wrapper?.dataset.storyViewerPresentation).toBe(expected);
      const stageHost =
        presentation === "fixed-pane"
          ? wrapper?.querySelector<HTMLIFrameElement>("iframe.sv-viewport")
              ?.contentDocument
          : wrapper;
      expect(stageHost?.querySelector("div[data-story-stage]")).not.toBeNull();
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

  it("mounts fixed-pane stories in a same-origin viewport with live width and disposal", () => {
    const container = document.createElement("div");
    document.body.append(container);
    let updates = 0;
    let disposed = 0;
    const controller = layout(480);
    const mounted = mountStoryCanvas(container, story({ id: "v", title: "V", kind: "view" }, (root): StoryHandle => {
      expect(root.ownerDocument).toBe(container.querySelector("iframe")?.contentDocument);
      return { update: () => { updates += 1; }, dispose: () => { disposed += 1; } };
    }), {}, controller);
    loadViewport(container);
    const frame = container.querySelector<HTMLIFrameElement>("iframe.sv-viewport");
    expect(frame).not.toBeNull();
    expect(frame?.getAttribute("width")).toBe("480");
    expect(frame?.contentDocument?.querySelector("[data-story-stage]")).not.toBeNull();
    expect(container.querySelector("[data-story-stage]")).toBeNull();
    mounted.handle?.update({});
    expect(updates).toBe(1);
    controller.setCanvasWidth(640);
    expect(frame?.getAttribute("width")).toBe("640");
    mounted.handle?.dispose();
    mounted.handle?.dispose();
    mounted.handle?.update({});
    expect(disposed).toBe(1);
    expect(updates).toBe(1);
    expect(container.querySelector("iframe")).toBeNull();
    mounted.disposeMechanics();
    controller.dispose();
  });

  it("follows shared layout changes and unsubscribes with the canvas mechanics", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const controller = layout(480);
    const mounted = mountStoryCanvas(
      container,
      story({ id: "v", title: "V", kind: "view" }),
      {},
      controller,
    );
    const frame = container.querySelector("iframe.sv-viewport");
    expect(frame?.getAttribute("width")).toBe("480");

    controller.setCanvasWidth(640);
    expect(frame?.getAttribute("width")).toBe("640");

    mounted.disposeMechanics();
    controller.setCanvasWidth(800);
    expect(frame?.getAttribute("width")).toBe("640");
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
    loadViewport(container);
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

describe("fixed-pane viewport", () => {
  it("mounts a same-origin iframe.sv-viewport whose document holds the stage", () => {
    const container = document.createElement("div");
    document.body.append(container);
    let mountRoot: Element | undefined;
    mountStoryCanvas(
      container,
      story({ id: "v", title: "V", kind: "view" }, (root) => {
        mountRoot = root;
        return { update: () => undefined, dispose: () => undefined };
      }),
      {},
      layout(480),
    );
    loadViewport(container);

    const frame = container.querySelector<HTMLIFrameElement>("iframe.sv-viewport");
    expect(frame).not.toBeNull();
    const doc = frame?.contentDocument ?? null;
    expect(doc).not.toBeNull();
    expect(mountRoot).toBeTruthy();
    expect(mountRoot?.ownerDocument).toBe(doc);
    expect(doc?.querySelector("div[data-story-stage]")).toBe(mountRoot);
  });

  it("lets the consumer prepare the iframe document before mounting", () => {
    const container = document.createElement("div");
    document.body.append(container);
    let prepared: Document | undefined;
    mountStoryCanvas(
      container,
      story({ id: "v", title: "V", kind: "view" }, (root) => {
        expect(prepared).toBe(root.ownerDocument);
        expect(root.ownerDocument.querySelector("link[data-story-style]")).not.toBeNull();
        return { update: () => undefined, dispose: () => undefined };
      }),
      {},
      layout(480),
      (doc) => {
        prepared = doc;
        const link = doc.createElement("link");
        link.dataset.storyStyle = "";
        doc.head.append(link);
      },
    );
    loadViewport(container);
    expect(prepared).toBe(container.querySelector("iframe")?.contentDocument);
    const stage = prepared?.querySelector("[data-story-stage]");
    container.querySelector("iframe")?.dispatchEvent(new Event("load"));
    expect(container.querySelector("iframe")?.contentDocument).toBe(prepared);
    expect(prepared?.querySelector("[data-story-stage]")).toBe(stage);
  });

  it("waits for the srcdoc document before preparing and mounting a fixed-pane story", () => {
    const container = document.createElement("div");
    document.body.append(container);
    let mounts = 0;
    let updates = 0;
    let disposes = 0;
    let prepared: Document | undefined;
    const mounted = mountStoryCanvas(container, story({ id: "v", title: "V", kind: "view" }, (root): StoryHandle => {
      mounts += 1;
      expect(prepared).toBe(root.ownerDocument);
      return { update: () => { updates += 1; }, dispose: () => { disposes += 1; } };
    }), { storyId: "v" }, layout(), (doc) => { prepared = doc; });
    expect(mounts).toBe(0);
    expect(container.querySelector("[data-story-ready]")).toBeNull();
    mounted.handle?.update({ storyId: "v", variant: "next" });
    expect(updates).toBe(0);
    container.querySelector("iframe")?.dispatchEvent(new Event("load"));
    expect(mounts).toBe(1);
    expect(container.querySelector("[data-story-ready]")?.dataset.storyReady).toBe("true");
    expect(updates).toBe(0);
    mounted.handle?.update({ storyId: "v", variant: "next" });
    expect(updates).toBe(1);
    mounted.handle?.dispose();
    mounted.handle?.dispose();
    expect(disposes).toBe(1);
  });

  it("does not mount a fixed-pane story after the canvas is disposed before load", () => {
    const container = document.createElement("div");
    document.body.append(container);
    let mounts = 0;
    const mounted = mountStoryCanvas(container, story({ id: "v", title: "V", kind: "view" }, (): StoryHandle => {
      mounts += 1;
      return { update: () => undefined, dispose: () => undefined };
    }), {}, layout());
    mounted.disposeMechanics();
    container.querySelector("iframe")?.dispatchEvent(new Event("load"));
    expect(mounts).toBe(0);
  });

  it("keeps the viewport width attribute in step with the layout canvasWidth", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const controller = layout(480);
    const mounted = mountStoryCanvas(
      container,
      story({ id: "v", title: "V", kind: "view" }),
      {},
      controller,
    );
    const frame = container.querySelector<HTMLIFrameElement>("iframe.sv-viewport");

    expect(frame?.getAttribute("width")).toBe("480");
    controller.setCanvasWidth(640);
    expect(frame?.getAttribute("width")).toBe("640");

    mounted.disposeMechanics();
    controller.setCanvasWidth(800);
    expect(frame?.getAttribute("width")).toBe("640");
    controller.dispose();
  });

  it("delivers story updates to the mounted story and ignores them after disposal", () => {
    const seen: Array<StoryContext | undefined> = [];
    let updates = 0;
    const container = document.createElement("div");
    document.body.append(container);
    const mounted = mountStoryCanvas(
      container,
      story({ id: "v", title: "V", kind: "view" }, (): StoryHandle => ({
        update: (next: StoryContext) => {
          updates += 1;
          seen.push(next);
        },
        dispose: () => undefined,
      })),
      { storyId: "v" },
      layout(),
    );
    loadViewport(container);

    mounted.handle?.update({ storyId: "v", variant: "two" });
    expect(updates).toBe(1);
    expect(seen.at(-1)?.variant).toBe("two");

    mounted.handle?.dispose();
    mounted.handle?.update({ storyId: "v", variant: "three" });
    expect(updates).toBe(1);
  });

  it("disposes the story once and removes the viewport on story disposal", () => {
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
    loadViewport(container);
    const frame = container.querySelector<HTMLIFrameElement>("iframe.sv-viewport");
    expect(frame).not.toBeNull();

    mounted.handle?.dispose();
    mounted.handle?.dispose();
    expect(disposed).toBe(1);
    expect(container.querySelector("iframe.sv-viewport")).toBeNull();
  });

  it("moves a component into a real selected viewport and back to fill without overlap", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const controller = layout(640);
    let mounts = 0;
    let disposes = 0;
    const mounted = mountStoryCanvas(container, story({ id: "c", title: "C", kind: "component" }, (): StoryHandle => {
      mounts += 1;
      return { update: () => undefined, dispose: () => { disposes += 1; } };
    }), {}, controller);
    expect(mounts).toBe(1);
    expect(container.querySelector("iframe")).toBeNull();
    expect(container.querySelector("section")?.style.width).toBe("100%");

    controller.setCanvasWidth(640);
    const frame = container.querySelector<HTMLIFrameElement>("iframe.sv-viewport");
    expect(frame?.getAttribute("width")).toBe("640");
    loadViewport(container);
    expect(mounts).toBe(2);
    expect(disposes).toBe(1);
    controller.setCanvasHeight(400);
    expect(frame?.getAttribute("height")).toBe("400");
    expect(mounts).toBe(2);

    controller.fillCanvasWidth();
    controller.fillCanvasHeight();
    expect(container.querySelector("iframe")).toBeNull();
    expect(container.querySelector("[data-story-stage]")?.ownerDocument).toBe(document);
    expect(mounts).toBe(3);
    expect(disposes).toBe(2);
    mounted.disposeMechanics();
    controller.dispose();
  });

  it("uses a fluid-width real viewport when a fill view selects a height", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const controller = layout();
    const mounted = mountStoryCanvas(container, story({ id: "f", title: "F", kind: "view", presentation: "fill" }), {}, controller);
    expect(container.querySelector("iframe")).toBeNull();
    controller.setCanvasHeight(400);
    const frame = container.querySelector<HTMLIFrameElement>("iframe.sv-viewport");
    expect(frame?.style.width).toBe("100%");
    expect(frame?.getAttribute("height")).toBe("400");
    mounted.disposeMechanics();
    controller.dispose();
  });

  it("keeps component and fill presentations on the plain host document", () => {
    for (const descriptor of [
      { id: "c", title: "C", kind: "component" },
      { id: "f", title: "F", kind: "view", presentation: "fill" },
    ] as StoryDescriptor[]) {
      const container = document.createElement("div");
      document.body.append(container);
      let mountRoot: Element | undefined;
      mountStoryCanvas(
        container,
        story(descriptor, (root) => {
          mountRoot = root;
          return { update: () => undefined, dispose: () => undefined };
        }),
        {},
        layout(),
      );

      expect(container.querySelector("iframe")).toBeNull();
      expect(mountRoot?.ownerDocument).toBe(document);
    }
  });
});
