// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import CesiumNavigation from './CesiumNavigation';
import { useSolarStore } from '../../store/solarStore';
import { useFlightStore } from '../../store/flightStore';

afterEach(cleanup);
const navigation = { setSuspended: vi.fn(), dispose: vi.fn(), zoom: vi.fn(), orient: vi.fn() };

it('右上工具条：面板入口、模拟飞行与相机按钮按太阳系工具条的顺序排列', () => {
  const onLayers = vi.fn(), onReceivers = vi.fn();
  render(<CesiumNavigation navigation={navigation} layersOpen onLayers={onLayers} onReceivers={onReceivers} />);
  const labels = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'));
  expect(labels).toEqual(['图层与底图', '本地 ADS-B / AIS 连接设置', '太阳与空间天气', '打开模拟飞行', '放大', '缩小', '朝北', '俯视']);
  expect(screen.getByRole('button', { name: '图层与底图' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: '图层与底图' }));
  expect(onLayers).toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '本地 ADS-B / AIS 连接设置' }));
  expect(onReceivers).toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '太阳与空间天气' }));
  expect(useSolarStore.getState().open).toBe(true);
  const before = useFlightStore.getState().entryRequest;
  fireEvent.click(screen.getByRole('button', { name: '打开模拟飞行' }));
  expect(useFlightStore.getState().entryRequest).toBe(before + 1);
  fireEvent.click(screen.getByRole('button', { name: '放大' }));
  expect(navigation.zoom).toHaveBeenCalledWith(1);
});

it('飞行中禁用相机按钮与模拟飞行入口', () => {
  useFlightStore.setState({ phase: 'flying' });
  render(<CesiumNavigation navigation={navigation} layersOpen={false} onLayers={() => {}} onReceivers={() => {}} />);
  expect((screen.getByRole('button', { name: '放大' }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole('button', { name: '打开模拟飞行' }) as HTMLButtonElement).disabled).toBe(true);
  useFlightStore.setState({ phase: 'idle' });
});
