/**
 * Drawing ahead: the next picture is begun while the one before it is still being drawn and shown, so
 * that the main thread and the workers work at the same time. The price is that what is seen is one
 * picture older.
 */
export function createAhead<T>() {
  let held: { shot: T; of: object; W: number; H: number } | undefined;
  return {
    /** Forget what is under way: the flight is paused, or the workers are new. */
    clear() { held = undefined; },
    /**
     * Hand in the picture just begun and get the one to show: the one begun last time, or nothing if
     * there is none of the same flight (`of`) and the same screen size.
     */
    swap(shot: T, of: object, W: number, H: number): T | undefined {
      const before = held;
      held = { shot, of, W, H };
      return before && before.of === of && before.W === W && before.H === H ? before.shot : undefined;
    },
  };
}
