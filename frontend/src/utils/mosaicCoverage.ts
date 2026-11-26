import { computeMosaicPlan, localizedMosaicSource, type MosaicBBox, type MosaicSource } from './tileMosaic';
import { fill, textOf } from '../i18n/catalog';
import { currentLanguage } from '../i18n/store';
import { P6D_MOSAIC_TEXT } from '../i18n/catalogs/p6dMosaic';

const tx = (id: string, v?: Record<string, string | number>): string => {
  const s = textOf(currentLanguage(), P6D_MOSAIC_TEXT[id], "p6dMosaic", id);
  return v ? fill(s, v) : s;
};
/**
 * Probe the center and four corners; missing coverage can lower zoom, access/network errors cannot.
 * notify 只回传事实数据（当前级别与即将检查的下一级），文案由调用方按当前语言取词。
 */
export async function resolveMosaicCoverage(source: MosaicSource, bbox: MosaicBBox, requestedZoom: number, release: number | null | undefined,
  signal: AbortSignal, notify?: (info: { z: number; nextZ: number }) => void, fetcher: typeof fetch = fetch) {
  const label = localizedMosaicSource(source).label;
  for (let z = requestedZoom; z >= 0; z--) {
    if (signal.aborted) throw new DOMException('aborted', 'AbortError');
    const plan = computeMosaicPlan(bbox, z, source.tileSize);
    const left = plan.colStart, right = left + plan.cols - 1, top = plan.rowStart, bottom = top + plan.rows - 1;
    const urls = [...new Set([[left, top], [right, top], [left, bottom], [right, bottom], [left + Math.floor(plan.cols / 2), top + Math.floor(plan.rows / 2)]].map(([x, y]) => source.buildUrl(z, ((x % 2 ** z) + 2 ** z) % 2 ** z, y, release)))];
    const statuses = await Promise.all(urls.map(async url => {
      const c = new AbortController(), abort = () => c.abort();
      signal.addEventListener('abort', abort, { once: true }); const timer = setTimeout(abort, 15000);
      try {
        if (signal.aborted) throw new DOMException('aborted', 'AbortError');
        const response = await fetcher(url, { signal: c.signal });
        if (response.status === 404 || response.status === 204) return 404;
        if (!response.ok) throw Error(tx("upstreamRejected", { source: label, status: response.status, hint: source.id === 'esri-wayback' ? tx("waybackBatchHint") : "" }));
        if (!response.headers.get('content-type')?.startsWith('image/')) throw Error(tx("notImagery", { source: label }));
        return 200;
      } catch (error) {
        if (signal.aborted) throw new DOMException('aborted', 'AbortError');
        throw error instanceof Error && error.message.includes(label) ? error : Error(tx("networkTimeout", { source: label }));
      } finally { clearTimeout(timer); signal.removeEventListener('abort', abort); }
    }));
    if (statuses.every(status => status === 200)) return { ...plan, bbox, requestedZoom };
    if (z > 0) notify?.({ z, nextZ: z - 1 });
  }
  throw Error(tx("noCoverage"));
}
