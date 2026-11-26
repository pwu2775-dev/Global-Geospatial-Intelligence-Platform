import { computeMosaicPlan, type MosaicBBox, type MosaicSource } from './tileMosaic';
/**
 * Probe the center and four corners; missing coverage can lower zoom, access/network errors cannot.
 * notify 只回传事实数据（当前级别与即将检查的下一级），文案由调用方按当前语言取词。
 */
export async function resolveMosaicCoverage(source: MosaicSource, bbox: MosaicBBox, requestedZoom: number, release: number | null | undefined,
  signal: AbortSignal, notify?: (info: { z: number; nextZ: number }) => void, fetcher: typeof fetch = fetch) {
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
        if (!response.ok) throw Error(`${source.label} 请求被上游拒绝或服务异常（HTTP ${response.status}）；不是影像级别不足，请稍后重试${source.id === 'esri-wayback' ? '或在历史影像中更换发布批次' : ''}`);
        if (!response.headers.get('content-type')?.startsWith('image/')) throw Error(`${source.label} 返回的不是影像，请更换信源或发布批次`);
        return 200;
      } catch (error) {
        if (signal.aborted) throw new DOMException('aborted', 'AbortError');
        throw error instanceof Error && error.message.includes(source.label) ? error : Error(`${source.label} 网络、跨域或超时错误，不能据此判定影像级别；请重试`);
      } finally { clearTimeout(timer); signal.removeEventListener('abort', abort); }
    }));
    if (statuses.every(status => status === 200)) return { ...plan, bbox, requestedZoom };
    if (z > 0) notify?.({ z, nextZ: z - 1 });
  }
  throw Error('该信源在选区内没有可导出的影像，请更换信源或发布批次');
}
