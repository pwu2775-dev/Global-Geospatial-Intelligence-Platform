/** Hover only needs an any-hit result. Query one source per frame and stop at
 * the first hit; clicks still use the complete, ordered feature query. */
type Point = { x: number; y: number };
type Scheduler = { request: (fn: () => void) => number; cancel: (id: number) => void };

export function groupHoverLayers(
  ids: string[],
  getLayer: (id: string) => { source?: unknown; visibility?: unknown } | undefined,
): string[][] {
  const groups = new Map<string, string[]>();
  for (const id of ids) {
    const layer = getLayer(id);
    if (!layer || typeof layer.source !== "string" || layer.visibility === "none") continue;
    const group = groups.get(layer.source) ?? [];
    group.push(id);
    groups.set(layer.source, group);
  }
  return [...groups.values()];
}

export function createHoverQuery(
  query: (point: Point, layers: string[]) => boolean,
  onResult: (hit: boolean) => void,
  scheduler: Scheduler = { request: (fn) => requestAnimationFrame(fn), cancel: (id) => cancelAnimationFrame(id) },
) {
  let frame: number | null = null;
  let generation = 0;
  const cancel = () => {
    generation++;
    if (frame !== null) scheduler.cancel(frame);
    frame = null;
  };
  return {
    cancel,
    request(point: Point, groups: string[][]) {
      cancel();
      const token = generation, p = { x: point.x, y: point.y };
      const queue = groups.map(group => [...group]);
      let index = 0;
      if (!queue.length) { onResult(false); return; }
      const step = () => {
        frame = null;
        if (token !== generation) return;
        const hit = query(p, queue[index++]);
        if (token !== generation) return;
        if (hit || index === queue.length) onResult(hit);
        else frame = scheduler.request(step);
      };
      frame = scheduler.request(step);
    },
  };
}
