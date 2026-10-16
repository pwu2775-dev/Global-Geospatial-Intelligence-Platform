import { expect, it, vi } from 'vitest';
import { resolveMosaicCoverage } from './mosaicCoverage';
import { getMosaicSource } from './tileMosaic';
const bbox = { west: 63.56, east: 63.57, south: 45.99, north: 46.00 };
const response = (status: number) => ({ status, ok: status === 200, headers: new Headers({ 'content-type': 'image/jpeg' }) }) as Response;
it('downgrades missing Z19 and Z18 to actual Z17 without changing the selection', async () => {
  const fetcher = vi.fn(async (url: any) => response(String(url).includes('/esri/17/') ? 200 : 404));
  const result = await resolveMosaicCoverage(getMosaicSource('esri-satellite'), bbox, 19, null, new AbortController().signal, undefined, fetcher as typeof fetch);
  expect(result.zoom).toBe(17); expect(result.cropWidth).toBeLessThan(2000);
  expect(result.bbox).toEqual(bbox);
});
it('retains Z19 where imagery exists', async () => {
  const result = await resolveMosaicCoverage(getMosaicSource('esri-satellite'), bbox, 19, null, new AbortController().signal, undefined, vi.fn(async () => response(200)) as typeof fetch);
  expect(result.zoom).toBe(19);
});
it('does not disguise a forbidden Wayback release as missing spatial coverage', async () => {
  const fetcher = vi.fn(async () => response(403));
  await expect(resolveMosaicCoverage(getMosaicSource('esri-wayback'), bbox, 19, 26334, new AbortController().signal, undefined, fetcher as typeof fetch)).rejects.toThrow('403');
  expect(fetcher.mock.calls.length).toBeLessThanOrEqual(5);
});
it('stops immediately when cancelled', async () => {
  const c = new AbortController(); c.abort(); const fetcher = vi.fn();
  await expect(resolveMosaicCoverage(getMosaicSource('esri-satellite'), bbox, 19, null, c.signal, undefined, fetcher)).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});
