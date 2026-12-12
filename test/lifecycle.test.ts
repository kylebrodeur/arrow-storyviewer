import { describe, expect, it } from "vitest";

import type {
  StoryContext,
  StoryDescriptor,
  StoryHandle,
  StoryModule,
} from "../src/index.js";
import { createChromeLifecycle, mountArrowStory, ownStoryHandle } from "../src/index.js";

const descriptor: StoryDescriptor = {
  id: "sample",
  title: "Sample",
  kind: "component",
};

interface Recorder {
  mounts: number;
  disposes: number;
  updates: StoryContext[];
}

function recordingStory(recorder: Recorder): StoryModule {
  return {
    descriptor,
    mount: (_root: Element, context: StoryContext): StoryHandle => {
      recorder.mounts += 1;
      recorder.updates.push(context);
      return {
        update: (next: StoryContext) => {
          recorder.updates.push(next);
        },
        dispose: () => {
          recorder.disposes += 1;
        },
      };
    },
  };
}

describe("mountArrowStory", () => {
  it("mounts once and forwards context updates to the story handle", () => {
    const recorder: Recorder = { mounts: 0, disposes: 0, updates: [] };
    const root = new EventTarget() as unknown as Element;
    const handle = mountArrowStory({
      root,
      story: recordingStory(recorder),
      context: { variant: "first" },
    });
    handle.update({ variant: "second" });

    expect(recorder.mounts).toBe(1);
    expect(recorder.updates).toEqual([{ variant: "first" }, { variant: "second" }]);
  });

  it("disposes exactly once and ignores updates after disposal", () => {
    const recorder: Recorder = { mounts: 0, disposes: 0, updates: [] };
    const handle = mountArrowStory({
      root: new EventTarget() as unknown as Element,
      story: recordingStory(recorder),
      context: {},
    });

    handle.dispose();
    handle.dispose();
    handle.update({ variant: "late" });

    expect(recorder.disposes).toBe(1);
    expect(recorder.updates).toEqual([{}]);
  });

  it("allows a clean remount into the same root after disposal", () => {
    const root = new EventTarget() as unknown as Element;
    const first: Recorder = { mounts: 0, disposes: 0, updates: [] };
    const second: Recorder = { mounts: 0, disposes: 0, updates: [] };

    mountArrowStory({ root, story: recordingStory(first), context: {} }).dispose();
    mountArrowStory({ root, story: recordingStory(second), context: {} });

    expect(first.disposes).toBe(1);
    expect(second.mounts).toBe(1);
    expect(second.disposes).toBe(0);
  });
});

describe("ownStoryHandle", () => {
  it("wraps any handle into the ownership contract", () => {
    let disposes = 0;
    let updates = 0;
    const handle = ownStoryHandle({
      update: () => {
        updates += 1;
      },
      dispose: () => {
        disposes += 1;
      },
    });

    handle.update({});
    handle.dispose();
    handle.dispose();
    handle.update({});

    expect(updates).toBe(1);
    expect(disposes).toBe(1);
  });
});

describe("createChromeLifecycle", () => {
  it("aborts listeners and runs owned cleanup exactly once", () => {
    const lifecycle = createChromeLifecycle();
    const target = new EventTarget();
    let calls = 0;
    let cleanups = 0;
    target.addEventListener("change", () => (calls += 1), {
      signal: lifecycle.signal,
    });
    lifecycle.own(() => {
      cleanups += 1;
    });

    target.dispatchEvent(new Event("change"));
    lifecycle.dispose();
    lifecycle.dispose();
    target.dispatchEvent(new Event("change"));

    expect(calls).toBe(1);
    expect(cleanups).toBe(1);
  });

  it("unwinds in reverse order, continues after one error and rethrows the first", () => {
    const lifecycle = createChromeLifecycle();
    const order: string[] = [];
    lifecycle.own(() => order.push("outer"));
    lifecycle.own(() => {
      order.push("throwing");
      throw new Error("cleanup failed");
    });
    lifecycle.own(() => order.push("inner"));

    expect(() => lifecycle.dispose()).toThrow("cleanup failed");
    expect(order).toEqual(["inner", "throwing", "outer"]);
    expect(() => lifecycle.dispose()).not.toThrow();
  });

  it("runs resources registered after disposal immediately", () => {
    const lifecycle = createChromeLifecycle();
    lifecycle.dispose();

    let ran = 0;
    lifecycle.own(() => {
      ran += 1;
    });

    expect(ran).toBe(1);
  });
});
