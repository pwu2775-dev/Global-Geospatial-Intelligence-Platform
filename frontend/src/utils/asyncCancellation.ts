/** Await a value but discard it if its owning effect was cancelled meanwhile. */
export async function resolveUnlessCancelled<T>(
  promise: Promise<T>,
  isCancelled: () => boolean,
): Promise<T | null> {
  const value = await promise;
  return isCancelled() ? null : value;
}
