/** @vitest-environment jsdom */
/**
 * 场地分析浮窗的语言切换：按钮、模式页签、结果读数与说明随语言换词，
 * 数字分组走当前语言；切回中文后不残留英文/日文。
 */

import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
vi.mock('../../api/client', () => ({ default: { get: vi.fn() } }));
import SiteAnalysisPanel from './SiteAnalysisPanel';
import { useSiteAnalysisStore } from '../../store/siteAnalysisStore';
import { useRegionExportStore } from '../../store/regionExportStore';
import { useLanguageStore } from '../../i18n';

const bbox = { west: 0, south: 0, east: .002, north: .002 };
const sample = {
  rows: Array.from({ length: 25 }, () => Array(25).fill(10)),
  bbox: [0, 0, .002, .002] as [number, number, number, number],
  polygon: null,
  sampledAt: '2026-01-02T03:04:05.000Z',
};

function openPanel() {
  useSiteAnalysisStore.setState({ open: true, mode: 'earthwork', sample: null, result: null, baseline: 0, show: true });
  useRegionExportStore.setState({ bbox, polygon: null, drawMode: 'off' });
}

afterEach(() => {
  cleanup();
  useLanguageStore.setState({ language: 'zh-CN', manual: false });
});

it('换语言后按钮、模式页签与结果读数都跟着换，中文不再残留', () => {
  openPanel();
  render(<SiteAnalysisPanel />);
  // 采样结果来自已缓存网格：挂载后再写入 sample，避开「选区变化即清空」的重置。
  act(() => useSiteAnalysisStore.setState({ sample }));
  expect(screen.getByRole('button', { name: '采样并分析' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '挖填方' })).toBeTruthy();

  const body = () => screen.getByRole('dialog').textContent ?? '';
  act(() => useLanguageStore.getState().setLanguage('en'));
  expect(screen.getByRole('button', { name: 'Sample and analyse' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: '采样并分析' })).toBeNull();
  // 分组逗号来自当前语言，不是硬编码 zh-CN
  expect(body()).toMatch(/Valid plan area [\d,]+\.\d{2} m²/);
  expect(screen.getByRole('button', { name: 'Cut & fill' })).toBeTruthy();

  act(() => useLanguageStore.getState().setLanguage('ja'));
  expect(screen.getByRole('button', { name: 'サンプリングして解析' })).toBeTruthy();
  expect(body()).toMatch(/有効平面積 [\d,]+\.\d{2} m²/);
  expect(body()).not.toContain('Valid plan area');

  act(() => useLanguageStore.getState().setLanguage('zh-CN'));
  expect(screen.getByRole('button', { name: '采样并分析' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Sample and analyse' })).toBeNull();
});
