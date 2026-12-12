/**
 * The story type seam.
 *
 * The story contract is declared once, in the components package, and
 * this file is the only place arrow-storyviewer names it. A second story
 * shape would split the ecosystem again, so every consumer-facing story
 * type here is a re-export of the one contract.
 */

export type {
  Diagnostic,
  JsonValue,
  StoryChild,
  StoryContext,
  StoryDescriptor,
  StoryDescriptorKind,
  StoryFixture,
  StoryHandle,
  StoryModule,
  StoryPresentation,
  StoryStatus,
  StoryVariantMeta,
} from "arrow-components/stories/module";
export {
  validateStoryDescriptor,
  validateStoryModule,
} from "arrow-components/stories/module";
