# arrow-storyviewer

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

The generic Arrow StoryViewer: story discovery, canonical routes, a responsive canvas, consumer chrome slots, and lifecycle.

It reviews components and views. It is not an execution sandbox. Arrow's actual sandbox is the upstream `@arrow-js/sandbox` QuickJS/WASM runtime for user-authored code outside the host window realm.

## Install

```sh
npm install arrow-storyviewer
```

## What is in it

| Import | What it is |
|---|---|
| `discoverStories(sources)` | Loads story modules with failure isolation and duplicate id detection. |
| `ownStoryHandle`, `mountArrowStory` | Mount a story and own its handle: dispose once, update after dispose is a no-op. |
| `resolveStoryRoute`, `hrefForStory`, `storyForId` | Canonical story URLs and validated `?variant`/`?fixture` selections. |
| `presentationFor`, `mountStoryCanvas` | The canvas: replace-first mounting, presentation defaults, resize mechanics. |
| `startStoryViewer(options)` | The StoryViewer shell: story replacement, disposal cascade, and consumer render seams. |
| `createChromeLifecycle`, `bindHorizontalResize` | Chrome lifecycle and drag resizing with cleanup bound to it. |
| `createLayoutController`, `WIDTH_PRESETS`, `fallbackStorage` | Shared canvas width state with per-viewer persistence. |

`src/story-viewer.css` is the package stylesheet, exported as `arrow-storyviewer/story-viewer.css`. Every class is prefixed `sv-`, so it does not collide with host styles and carries no consumer's visual language. The viewport has no iframe border, so its selected width is also its inner viewport width.

A fixed-pane story mounts into a same-origin `iframe.sv-viewport` with a deterministic `srcdoc` document. Components and fill views remain inline until a reviewer selects a width or height; either selection moves the story into the same real iframe viewport. `LayoutController` owns `canvasWidth`, `canvasHeight`, `widthFixed`, and `heightFixed`, with independent `fillCanvasWidth()` and `fillCanvasHeight()` restoration. `prepareStory(story, layout)` lets a consumer restore route-specific defaults before mounting. The story mounts after the iframe document is ready; updates are retained until then, and a load after disposal cannot remount it. The presentation wrapper exposes `data-story-ready="true"` only after the story mounts, so consumers can distinguish frame creation from story readiness. The width and height controls update the live iframe, giving the story its own real viewport for media queries and viewport units. The story's Arrow mount/update/dispose handle remains intact; component and fill presentations stay on the host document until a dimension is selected. The iframe is removed when its story or the canvas mechanics are disposed. `prepareViewport(document)` lets the consumer add its story's own styles before mounting; viewer chrome is not injected.

The story contract (`StoryModule`, `StoryContext`, `StoryHandle`, `StoryDescriptor`) is declared once in `arrow-components` and re-exported here. There is no second story shape.

## The consumer owns its presentation

A consumer supplies its own catalog, details, and reference render slots. `formatLink` maps canonical story URLs into the host document, and `routes` resolves them back. The package owns story replacement and lifecycle, not the consumer's product content or visual identity.

## The neutral stock tokens

The stylesheet defines a shared stock token layer on `.sv-presentation`: `--sv-page`, `--sv-surface`, `--sv-surface-raised`, `--sv-border`, `--sv-border-strong`, `--sv-text`, `--sv-text-muted`, `--sv-text-faint`, `--sv-accent`, `--sv-success`, `--sv-warning`, `--sv-danger`, and `--sv-font-mono`. The defaults are neutral, and every usage reads them as `var(--sv-name, fallback)` with the same neutral value as the fallback, so the stylesheet depends on no consumer's token names and carries no consumer palette.

A consumer overrides these by redefining the `--sv-` properties in its own stylesheet: on `.sv-presentation` for every viewer surface, or on a nested scope for one of them. The override is explicit and lives in the consumer's stylesheet. There is no theme API in JavaScript.

The presentation wrapper itself sets no background, color, or font. A story's production preview never inherits the package's styles: the fixed-pane story runs in its own frame document, and viewer chrome is not injected into it.

## Why discovery isolates failures

A story that cannot load or does not satisfy the story contract becomes a diagnostic, and valid stories survive. A story that throws in the canvas becomes an inline diagnostic rather than taking down the catalog.

## Licence

MIT.
