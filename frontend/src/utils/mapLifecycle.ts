import type maplibregl from "maplibre-gl";

export type MapPhase = "active" | "disposing" | "disposed";

type Disposer = () => void;

interface Entry {
  phase: MapPhase;
  disposers: Set<Disposer>;
}

const entries = new WeakMap<maplibregl.Map, Entry>();

function getOrCreateEntry(map: maplibregl.Map): Entry {
  const existing = entries.get(map);
  if (existing) return existing;

  const entry: Entry = { phase: "active", disposers: new Set() };
  entries.set(map, entry);
  return entry;
}

export function registerMapDisposer(map: maplibregl.Map, cleanup: () => void): () => void {
  const entry = getOrCreateEntry(map);
  let called = false;
  const once = () => {
    if (called) return;
    called = true;
    cleanup();
  };

  if (entry.phase === "disposed" || entry.phase === "disposing") {
    try {
      once();
    } catch (error) {
      console.warn("[mapLifecycle]", error);
    }
    return once;
  }

  entry.disposers.add(once);
  return () => {
    entry.disposers.delete(once);
    once();
  };
}

export function disposeMap(map: maplibregl.Map): void {
  const entry = getOrCreateEntry(map);
  if (entry.phase !== "active") return;

  entry.phase = "disposing";
  const disposers = Array.from(entry.disposers);
  entry.disposers.clear();
  try {
    for (const disposer of disposers) {
      try {
        disposer();
      } catch (error) {
        console.warn("[mapLifecycle]", error);
      }
    }
  } finally {
    entry.phase = "disposed";
  }
}

export function getMapPhase(map: maplibregl.Map): MapPhase {
  return getOrCreateEntry(map).phase;
}

export function isMapActive(map: maplibregl.Map): boolean {
  return getMapPhase(map) === "active";
}
