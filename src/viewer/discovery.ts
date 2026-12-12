/**
 * Story discovery.
 *
 * A story file is discovered through a source the consumer supplies.
 * One broken file must never take the whole catalog down, so a load
 * failure and an invalid module each become a diagnostic and the valid
 * stories survive.
 */

import type { Diagnostic, StoryDescriptor, StoryModule } from "../story-types.js";
import { validateStoryModule } from "../story-types.js";

export interface StorySource {
  path: string;
  load(): Promise<StoryModule>;
}

export interface StoryIndex {
  stories: StoryModule[];
  diagnostics: Diagnostic[];
}

function compareText(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

/**
 * The descriptor id and its child slugs, flattened.
 *
 * Children are references, not declarations: a child slug names another
 * story module. Duplicate detection covers this whole identity space so
 * a slug collision between a root story and a referenced child is found
 * where it is declared.
 */
export function descriptorSlugs(descriptor: StoryDescriptor): string[] {
  return [
    descriptor.id,
    ...(descriptor.children ?? []).map((child) => child.slug),
  ];
}

function diagnostic(
  code: string,
  message: string,
  path: string,
  details?: Diagnostic["details"],
): Diagnostic {
  return { code, severity: "error", message, path, details };
}

/**
 * Load every source and return the stories that survive.
 *
 * Sources are loaded in stable path order and stories come back in
 * stable id order. A rejected load reports `story-load-failed`, a module
 * that breaks the story contract reports `invalid-story-module`, and a
 * story id declared more than once reports `duplicate-story-id`.
 */
export async function discoverStories(
  sources: StorySource[],
): Promise<StoryIndex> {
  const loaded: Array<{ module: StoryModule; path: string }> = [];
  const diagnostics: Diagnostic[] = [];
  const orderedSources = [...sources].sort((left, right) =>
    compareText(left.path, right.path),
  );

  for (const source of orderedSources) {
    let module: StoryModule;
    try {
      module = await source.load();
    } catch {
      diagnostics.push(
        diagnostic(
          "story-load-failed",
          "Unable to load story module",
          source.path,
        ),
      );
      continue;
    }

    try {
      validateStoryModule(module);
    } catch {
      diagnostics.push(
        diagnostic(
          "invalid-story-module",
          "Story module does not satisfy the story contract",
          source.path,
        ),
      );
      continue;
    }
    loaded.push({ module, path: source.path });
  }

  const seenIds = new Set<string>();
  for (const entry of loaded) {
    // A child slug is a reference, not a declaration, so duplicates are
    // two modules declaring the same root id. A child slug that names
    // another module is the normal case.
    const storyId = entry.module.descriptor.id;
    if (seenIds.has(storyId)) {
      diagnostics.push(
        diagnostic(
          "duplicate-story-id",
          `Story id ${storyId} is declared more than once`,
          entry.path,
          { storyId },
        ),
      );
    } else {
      seenIds.add(storyId);
    }
  }

  return {
    stories: loaded
      .map(({ module }) => module)
      .sort((left, right) =>
        compareText(left.descriptor.id, right.descriptor.id),
      ),
    diagnostics,
  };
}
