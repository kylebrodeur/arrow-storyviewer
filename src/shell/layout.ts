/**
 * StoryViewer layout state.
 *
 * The canvas width is the one piece of layout state a story sandbox
 * keeps. It persists across sessions under a caller-chosen key, and a
 * preferred width from a story applies only until the user has resized
 * the canvas by hand.
 */

export const WIDTH_PRESETS = [280, 360, 480, 640, 800] as const;

const MIN_CANVAS_WIDTH = 240;
const MAX_CANVAS_WIDTH = 1600;
const DEFAULT_CANVAS_WIDTH = 480;
const MIN_CANVAS_HEIGHT = 240;
const MAX_CANVAS_HEIGHT = 1600;
const DEFAULT_CANVAS_HEIGHT = 600;

export interface LayoutSnapshot {
  canvasWidth: number;
  canvasHeight: number;
  widthFixed: boolean;
  heightFixed: boolean;
}

export interface LayoutController {
  snapshot(): LayoutSnapshot;
  subscribe(listener: (snapshot: LayoutSnapshot) => void): () => void;
  setCanvasWidth(width: number): void;
  setCanvasHeight(height: number): void;
  fillCanvasWidth(): void;
  fillCanvasHeight(): void;
  applyPreferredCanvasWidth(width: number): void;
  dispose(): void;
}

export interface CreateLayoutControllerOptions {
  storage?: Storage;
  storageKey: string;
  canvasWidth?: number;
}

function clampWidth(width: number): number {
  return Math.min(
    MAX_CANVAS_WIDTH,
    Math.max(MIN_CANVAS_WIDTH, Math.round(width)),
  );
}

function clampHeight(height: number): number {
  return Math.min(
    MAX_CANVAS_HEIGHT,
    Math.max(MIN_CANVAS_HEIGHT, Math.round(height)),
  );
}

function availableStorage(): Storage {
  try {
    return globalThis.localStorage ?? fallbackStorage();
  } catch {
    return fallbackStorage();
  }
}

/**
 * An in-memory `Storage`.
 *
 * The story viewer state is a convenience, not a requirement, so storage that is
 * unavailable (or full, or throwing) degrades to memory rather than
 * failing the story viewer.
 */
export function fallbackStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length(): number {
      return values.size;
    },
    clear(): void {
      values.clear();
    },
    getItem(key: string): string | null {
      return values.get(key) ?? null;
    },
    key(index: number): string | null {
      return [...values.keys()][index] ?? null;
    },
    removeItem(key: string): void {
      values.delete(key);
    },
    setItem(key: string, value: string): void {
      values.set(key, String(value));
    },
  };
}

function readStoredWidth(storage: Storage, storageKey: string): number | undefined {
  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return undefined;
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && "canvasWidth" in parsed) {
      const width: unknown = parsed.canvasWidth;
      return typeof width === "number" ? width : undefined;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * Create the layout controller for one story viewer.
 *
 * `setCanvasWidth` is the user's resize and locks out later preferred
 * widths; `applyPreferredCanvasWidth` is a story's preference and takes
 * effect only while the user has not adjusted the canvas.
 */
export function createLayoutController(
  options: CreateLayoutControllerOptions,
): LayoutController {
  const storage = options.storage ?? availableStorage();
  let canvasWidth = clampWidth(
    readStoredWidth(storage, options.storageKey) ??
      options.canvasWidth ??
      DEFAULT_CANVAS_WIDTH,
  );
  let userAdjusted =
    readStoredWidth(storage, options.storageKey) !== undefined;
  let canvasHeight = DEFAULT_CANVAS_HEIGHT;
  let widthFixed = false;
  let heightFixed = false;
  let disposed = false;
  const listeners = new Set<(snapshot: LayoutSnapshot) => void>();

  const snapshot = (): LayoutSnapshot => ({ canvasWidth, canvasHeight, widthFixed, heightFixed });
  const publish = (): void => {
    try {
      storage.setItem(options.storageKey, JSON.stringify({ canvasWidth }));
    } catch {
      // In-memory state remains authoritative when storage is unavailable.
    }
    const current = snapshot();
    for (const listener of listeners) listener(current);
  };

  return {
    snapshot,
    subscribe(listener: (snapshot: LayoutSnapshot) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setCanvasWidth(width: number): void {
      if (disposed) return;
      userAdjusted = true;
      canvasWidth = clampWidth(width);
      widthFixed = true;
      publish();
    },
    setCanvasHeight(height: number): void {
      if (disposed) return;
      canvasHeight = clampHeight(height);
      heightFixed = true;
      publish();
    },
    fillCanvasWidth(): void {
      if (disposed) return;
      widthFixed = false;
      publish();
    },
    fillCanvasHeight(): void {
      if (disposed) return;
      heightFixed = false;
      publish();
    },
    applyPreferredCanvasWidth(width: number): void {
      if (disposed || userAdjusted) return;
      canvasWidth = clampWidth(width);
      publish();
    },
    dispose(): void {
      disposed = true;
      listeners.clear();
    },
  };
}
