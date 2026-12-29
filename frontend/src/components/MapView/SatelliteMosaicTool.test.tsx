// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
vi.mock('./MapView', () => ({ useMap: () => null }));
vi.mock('../../hooks/useWaybackReleases', () => ({ useWaybackReleases: () => ({ releases: [{ releaseNum: 63116, date: '2026-09-24' }], loading: false, error: '' }) }));
vi.mock('../../utils/mosaicCoverage', () => ({ resolveMosaicCoverage: vi.fn() }));
vi.mock('../../utils/tileMosaic', async importOriginal => {
  const actual = await importOriginal<typeof import('../../utils/tileMosaic')>();
  return { ...actual, probeMosaicSource: vi.fn(async () => ({ ok: true })), stitchMosaic: vi.fn(), canvasToBlob: vi.fn(async () => new Blob(['image'])) };
});
import SatelliteMosaicTool from './SatelliteMosaicTool';
import { useMapStore } from '../../store/mapStore';
import { useMosaicStore } from '../../store/mosaicStore';
import { resolveMosaicCoverage } from '../../utils/mosaicCoverage';
import { computeMosaicPlan, MissingMosaicTileError, stitchMosaic, canvasToBlob } from '../../utils/tileMosaic';
const bbox = { west: 63.563, east: 63.565, south: 45.995, north: 45.997 };
beforeEach(() => {
  vi.clearAllMocks();
  useMosaicStore.getState().reset(); useMosaicStore.getState().setSelection(bbox, null);
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:test'), revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as any);
  vi.mocked(stitchMosaic).mockImplementation(async () => ({ canvas: document.createElement('canvas'), failed: 0 }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
it('exports actual lower zoom pixels and tells the user rather than labeling upscaled output Z19', async () => {
  vi.mocked(resolveMosaicCoverage).mockResolvedValue({ ...computeMosaicPlan(bbox, 17), bbox, requestedZoom: 19 });
  render(<SatelliteMosaicTool />); fireEvent.click(screen.getByText('开始拼接导出'));
  await waitFor(() => expect(useMosaicStore.getState().status).toBe('done'));
  expect(useMosaicStore.getState().resultMeta).toMatchObject({ zoom: 17, requestedZoom: 19 });
  expect(vi.mocked(stitchMosaic).mock.calls[0][0].zoom).toBe(17);
  expect(screen.getByRole('status').textContent).toContain('已自动降至 Z17');
});
it('restarts the entire export at a lower zoom if an interior tile is missing after the probe', async () => {
  vi.mocked(resolveMosaicCoverage).mockImplementation(async (_source, box, z) => ({ ...computeMosaicPlan(box, z), bbox: box, requestedZoom: z }));
  vi.mocked(stitchMosaic).mockRejectedValueOnce(new MissingMosaicTileError()).mockResolvedValue({ canvas: document.createElement('canvas'), failed: 0 });
  render(<SatelliteMosaicTool />); fireEvent.click(screen.getByText('开始拼接导出'));
  await waitFor(() => expect(useMosaicStore.getState().status).toBe('done'));
  expect(useMosaicStore.getState().resultMeta).toMatchObject({ zoom: 18, requestedZoom: 19 });
  expect(vi.mocked(resolveMosaicCoverage).mock.calls.map(call => call[2])).toEqual([19, 18]);
});

it('uses an explicit catalog batch for historical export without changing the map batch', async () => {
  useMapStore.setState({ waybackReleaseNum: null });
  useMosaicStore.getState().setSourceId('esri-wayback');
  vi.mocked(resolveMosaicCoverage).mockResolvedValue({ ...computeMosaicPlan(bbox, 17), bbox, requestedZoom: 19 });
  render(<SatelliteMosaicTool />);
  await waitFor(() => expect((screen.getByLabelText('导出历史影像批次') as HTMLSelectElement).value).toBe('63116'));
  fireEvent.click(screen.getByText('开始拼接导出'));
  await waitFor(() => expect(useMosaicStore.getState().status).toBe('done'));
  expect(vi.mocked(resolveMosaicCoverage).mock.calls[0][3]).toBe(63116);
  expect(useMapStore.getState().waybackReleaseNum).toBeNull();
});

it('embeds EXIF geospatial metadata into the exported JPEG when the option is enabled', async () => {
  vi.mocked(resolveMosaicCoverage).mockResolvedValue({ ...computeMosaicPlan(bbox, 17), bbox, requestedZoom: 19 });
  vi.mocked(canvasToBlob).mockResolvedValue(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' }));
  render(<SatelliteMosaicTool />);
  const checkbox = screen.getByLabelText('写入地理元数据') as HTMLInputElement;
  expect(checkbox.checked).toBe(false);
  fireEvent.click(checkbox);
  expect(checkbox.checked).toBe(true);
  fireEvent.click(screen.getByText('开始拼接导出'));
  await waitFor(() => expect(useMosaicStore.getState().status).toBe('done'));
  expect(useMosaicStore.getState().resultMeta?.metadataEmbedded).toBe(true);
  expect(screen.getByText(/已写入地理元数据/)).toBeTruthy();
  const calls = vi.mocked(URL.createObjectURL).mock.calls;
  const blob = calls[calls.length - 1][0] as Blob;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  // FFD8 FFE1 = SOI + APP1(Exif)
  expect(bytes[0]).toBe(0xff);
  expect(bytes[1]).toBe(0xd8);
  expect(bytes[2]).toBe(0xff);
  expect(bytes[3]).toBe(0xe1);
});

it('includes mosaic-metadata.json and embeds per-chunk metadata in chunked ZIP exports', async () => {
  const big = { west: 100, east: 103, south: 20, north: 20.0001 };
  useMosaicStore.getState().setSourceId('esri-satellite');
  useMosaicStore.getState().setSelection(big, null);
  vi.mocked(resolveMosaicCoverage).mockResolvedValue({ ...computeMosaicPlan(big, 12), bbox: big, requestedZoom: 19 });
  vi.mocked(canvasToBlob).mockResolvedValue(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' }));
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,');
  render(<SatelliteMosaicTool />);
  fireEvent.click(screen.getByLabelText('写入地理元数据'));
  fireEvent.click(screen.getByText('开始拼接导出'));
  await waitFor(() => expect(useMosaicStore.getState().status).toBe('done'));
  const meta = useMosaicStore.getState().resultMeta!;
  expect(meta.chunked).toBe(true);
  expect(meta.metadataEmbedded).toBe(true);
  const calls = vi.mocked(URL.createObjectURL).mock.calls;
  const blob = calls[calls.length - 1][0] as Blob;
  const text = new TextDecoder('latin1').decode(new Uint8Array(await blob.arrayBuffer()));
  expect(text).toContain('mosaic-metadata.json');
  expect(text).toContain('ggip-mosaic-esri-satellite-z12-r0-c0.jpg');
  expect(text).toContain('mosaic-viewer.html');
  expect(text).toContain('ggip.mosaic.metadata/1');
});
