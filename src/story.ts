/**
 * Story mounting and ownership.
 *
 * A mounted story hands back a handle the sandbox owns. The two rules a
 * project would otherwise get wrong are enforced here rather than at
 * every mount site: `dispose` runs exactly once, and `update` after
 * `dispose` is a silent no-op.
 */

import type {
  StoryContext,
  StoryHandle,
  StoryModule,
} from "./story-types.js";

export interface MountArrowStoryInput {
  root: Element;
  story: StoryModule;
  context: StoryContext;
}

/**
 * Take ownership of a story handle.
 *
 * The wrapped handle disposes its story exactly once and ignores every
 * update after disposal. A parent that is tearing down while a child is
 * still updating is an ordinary race, not a mistake.
 */
export function ownStoryHandle(handle: StoryHandle): StoryHandle {
  let disposed = false;

  return {
    update(context: StoryContext): void {
      if (disposed) return;
      handle.update(context);
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      handle.dispose();
    },
  };
}

/**
 * Mount a story into a root and own the handle it returns.
 */
export function mountArrowStory(input: MountArrowStoryInput): StoryHandle {
  return ownStoryHandle(input.story.mount(input.root, input.context));
}
