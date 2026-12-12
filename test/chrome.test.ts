// @vitest-environment happy-dom

import { afterEach, describe, expect, it } from "vitest";

import type { ChromeLifecycle } from "../src/index.js";
import { bindHorizontalResize, createChromeLifecycle } from "../src/index.js";

afterEach(() => {
  document.body.replaceChildren();
  document.body.style.userSelect = "";
});

interface ResizeFixture {
  lifecycle: ChromeLifecycle;
  handle: HTMLElement;
  widths: number[];
  getWidth(): number;
  ends: number;
}

function startResize(
  options: {
    direction?: 1 | -1;
    minWidth?: number;
    startWidth?: number;
  } = {},
): ResizeFixture {
  const lifecycle = createChromeLifecycle();
  const handle = document.createElement("div");
  document.body.append(handle);
  const widths: number[] = [];
  let width = options.startWidth ?? 200;
  const fixture: ResizeFixture = {
    lifecycle,
    handle,
    widths,
    getWidth: () => width,
    ends: 0,
  };
  bindHorizontalResize({
    lifecycle,
    handle,
    currentWidth: () => width,
    setWidth: (next) => {
      width = next;
      widths.push(next);
    },
    ...(options.direction !== undefined ? { direction: options.direction } : {}),
    ...(options.minWidth !== undefined ? { minWidth: options.minWidth } : {}),
    onDragEnd: () => {
      fixture.ends += 1;
    },
  });
  return fixture;
}

function press(handle: HTMLElement, clientX: number): void {
  handle.dispatchEvent(
    new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
      clientX,
    }),
  );
}

function move(clientX: number): void {
  document.dispatchEvent(new MouseEvent("mousemove", { clientX }));
}

describe("horizontal resize ownership", () => {
  it("drags horizontally and suppresses document selection until release", () => {
    const fixture = startResize();

    press(fixture.handle, 100);
    expect(document.body.style.userSelect).toBe("none");
    move(150);
    expect(fixture.getWidth()).toBe(250);
    document.dispatchEvent(new MouseEvent("mouseup"));
    expect(document.body.style.userSelect).toBe("");
    move(220);
    expect(fixture.getWidth()).toBe(250);
  });

  it("removes an active drag and restores document selection on disposal", () => {
    const fixture = startResize();

    press(fixture.handle, 100);
    move(150);
    fixture.lifecycle.dispose();

    expect(document.body.style.userSelect).toBe("");
    move(260);
    expect(fixture.widths).toEqual([250]);
  });

  it("supports reverse-direction resizing and reports the end of the drag", () => {
    const fixture = startResize({ direction: -1 });

    press(fixture.handle, 100);
    move(130);
    expect(fixture.getWidth()).toBe(170);
    expect(fixture.ends).toBe(0);
    document.dispatchEvent(new MouseEvent("mouseup"));
    document.dispatchEvent(new MouseEvent("mouseup"));
    expect(fixture.ends).toBe(1);
  });

  it("aborts its signal before unwinding and starts no drag afterwards", () => {
    let abortedWhenOwned = false;
    const fixture = startResize();
    fixture.lifecycle.own(() => {
      abortedWhenOwned = fixture.lifecycle.signal.aborted;
    });

    fixture.lifecycle.dispose();
    expect(abortedWhenOwned).toBe(true);

    press(fixture.handle, 100);
    expect(document.body.style.userSelect).toBe("");
  });

  it("clamps the dragged width to the configured minimum", () => {
    const fixture = startResize({ minWidth: 220 });

    press(fixture.handle, 100);
    move(50);
    expect(fixture.getWidth()).toBe(220);
  });
});
