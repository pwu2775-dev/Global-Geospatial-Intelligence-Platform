import { createKeyRotator } from "./maptilerKeys";

export function parseMapillaryKeys(raw: string): string[] {
  return raw.split(",").map((k) => k.trim()).filter(Boolean);
}

const _keys = parseMapillaryKeys(((import.meta as any).env?.VITE_MAPILLARY_API_KEY ?? "") as string);
const _storage = typeof sessionStorage !== "undefined"
  ? sessionStorage
  : { getItem: () => null, setItem: () => {} };
const _rotator = createKeyRotator(_keys, _storage, "ggip-mapillary-key-idx");

export function activeMapillaryKey(): string { return _rotator.active(); }
export function advanceMapillaryKey(): boolean { return _rotator.advance(); }
export function hasAnyMapillaryKey(): boolean { return _keys.length > 0; }
