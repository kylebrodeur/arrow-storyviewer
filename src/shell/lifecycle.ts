/**
 * The chrome lifecycle.
 *
 * Every piece of story viewer chrome (listeners, subscriptions, drag bindings)
 * reports to one lifecycle. Disposal is the point of the exercise: it
 * aborts first so listeners are already detached, then unwinds what it
 * owns in reverse order, keeps going past a failing disposer and rethrows
 * the first error at the end.
 */

export interface ChromeLifecycle {
  readonly signal: AbortSignal;
  own(dispose: () => void): void;
  dispose(): void;
}

/**
 * Create a lifecycle that owns disposable resources.
 *
 * A resource registered after disposal runs immediately: a late owner is
 * a teardown race, not an error, and leaking it would be worse.
 */
export function createChromeLifecycle(): ChromeLifecycle {
  const controller = new AbortController();
  const resources: Array<() => void> = [];
  let disposed = false;

  return {
    signal: controller.signal,
    own(dispose: () => void): void {
      if (disposed) {
        dispose();
        return;
      }
      resources.push(dispose);
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      controller.abort();
      let firstError: unknown;
      for (let index = resources.length - 1; index >= 0; index -= 1) {
        try {
          resources[index]?.();
        } catch (error) {
          firstError ??= error;
        }
      }
      resources.length = 0;
      if (firstError !== undefined) throw firstError;
    },
  };
}
