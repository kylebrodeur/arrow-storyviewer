import { afterEach, describe, expect, it } from "vitest";
import { createLayoutController } from "../src/index.js";
import type { LayoutController } from "../src/index.js";

const controllers: LayoutController[] = [];
function layout() {
  const controller = createLayoutController({ storageKey: "arrow-storyviewer:test-viewport" });
  controllers.push(controller);
  return controller;
}

afterEach(() => {
  for (const controller of controllers.splice(0)) controller.dispose();
});

describe("StoryViewer viewport layout", () => {
  it("keeps width and height fluid until the reviewer selects them", () => {
    const controller = layout();
    expect(controller.snapshot()).toEqual({
      canvasWidth: 480,
      canvasHeight: 600,
      widthFixed: false,
      heightFixed: false,
    });
  });

  it("selects width and height independently and restores either to fill", () => {
    const controller = layout();
    const snapshots: unknown[] = [];
    controller.subscribe((snapshot) => snapshots.push(snapshot));

    controller.setCanvasWidth(640);
    controller.setCanvasHeight(400);
    expect(controller.snapshot()).toMatchObject({ canvasWidth: 640, canvasHeight: 400, widthFixed: true, heightFixed: true });

    controller.fillCanvasWidth();
    expect(controller.snapshot()).toMatchObject({ widthFixed: false, heightFixed: true });
    controller.fillCanvasHeight();
    expect(controller.snapshot()).toMatchObject({ widthFixed: false, heightFixed: false });
    expect(snapshots).toHaveLength(4);
  });

  it("stops publishing after disposal", () => {
    const controller = layout();
    let calls = 0;
    controller.subscribe(() => { calls += 1; });
    controller.dispose();
    controller.setCanvasWidth(640);
    controller.setCanvasHeight(400);
    expect(calls).toBe(0);
  });
});
