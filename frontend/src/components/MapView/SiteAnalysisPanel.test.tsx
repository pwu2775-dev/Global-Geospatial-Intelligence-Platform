// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('../../api/client', () => ({ default: { get: vi.fn() } }));
import apiClient from '../../api/client';
import SiteAnalysisPanel from './SiteAnalysisPanel';
import MeasureToolbar from './MeasureToolbar';
import { useSiteAnalysisStore } from '../../store/siteAnalysisStore';
import { useRegionExportStore } from '../../store/regionExportStore';
import { useMapStore } from '../../store/mapStore';
beforeEach(() => {
  useSiteAnalysisStore.setState({ open: true, mode: 'earthwork', sample: null, result: null, baseline: 0, show: true });
  useRegionExportStore.setState({ bbox: { west: 0, south: 0, east: .002, north: .002 }, polygon: null, drawMode: 'off' });
  vi.mocked(apiClient.get).mockResolvedValue({ data: { bbox: [0, 0, .002, .002], rows: Array.from({ length: 25 }, () => Array(25).fill(10)) } });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });
it('samples the shared selection, reuses DEM when design elevation changes, and never toggles map layers', async () => {
  const layers = useMapStore.getState().activeLayerIds;
  render(<SiteAnalysisPanel />);
  fireEvent.click(screen.getByRole('button', { name: '采样并分析' }));
  await waitFor(() => expect(useSiteAnalysisStore.getState().result?.cells.length).toBe(576));
  expect(useSiteAnalysisStore.getState().result!.fill).toBe(0);
  fireEvent.change(screen.getByLabelText('设计高程'), { target: { value: '20' } });
  await waitFor(() => expect(useSiteAnalysisStore.getState().result!.cut).toBe(0));
  expect(useSiteAnalysisStore.getState().result!.fill).toBeGreaterThan(0);
  expect(apiClient.get).toHaveBeenCalledTimes(1);
  expect(useMapStore.getState().activeLayerIds).toBe(layers);
  act(() => useRegionExportStore.getState().setDrawMode('rect'));
  expect(useSiteAnalysisStore.getState().result).toBeNull();
});
it('toolbar provides only the three new analysis modes and exits when existing measurement starts', () => {
  useSiteAnalysisStore.setState({ open: false });
  render(<MeasureToolbar />);
  fireEvent.click(screen.getByRole('button', { name: /^坡向分析：/ }));
  expect(useSiteAnalysisStore.getState().mode).toBe('aspect');
  expect(useSiteAnalysisStore.getState().open).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: /^测距：/ }));
  expect(useSiteAnalysisStore.getState().open).toBe(false);
  expect(useMapStore.getState().measureMode).toBe('distance');
});
it('does not request oversized sites or fabricate data on upstream failure', async () => {
  useRegionExportStore.setState({ bbox: { west: 0, south: 0, east: 1, north: 1 } });
  render(<SiteAnalysisPanel />);
  fireEvent.click(screen.getByRole('button', { name: '采样并分析' }));
  expect(apiClient.get).not.toHaveBeenCalled();
  expect(screen.getByRole('alert').textContent).toContain('20 公里');
  act(() => useRegionExportStore.setState({ bbox: { west: 0, south: 0, east: .002, north: .002 } }));
  vi.mocked(apiClient.get).mockRejectedValue(new Error('offline'));
  fireEvent.click(screen.getByRole('button', { name: '采样并分析' }));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('采样失败'));
  expect(useSiteAnalysisStore.getState().result).toBeNull();
});
it('aborts sampling on close and ignores a late upstream response', async () => {
  let resolve!: (value: any) => void;
  vi.mocked(apiClient.get).mockImplementation(() => new Promise(r => { resolve = r; }));
  render(<SiteAnalysisPanel />);
  fireEvent.click(screen.getByRole('button', { name: '采样并分析' }));
  const signal = vi.mocked(apiClient.get).mock.calls[0][1]?.signal;
  act(() => useSiteAnalysisStore.setState({ open: false }));
  expect(signal?.aborted).toBe(true);
  await act(async () => resolve({ data: { bbox: [0, 0, .002, .002], rows: Array.from({ length: 25 }, () => Array(25).fill(10)) } }));
  expect(useSiteAnalysisStore.getState().sample).toBeNull();
  expect(useSiteAnalysisStore.getState().result).toBeNull();
});
