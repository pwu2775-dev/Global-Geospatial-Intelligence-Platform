// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import EnergyTrendChart, { energyObservations } from './EnergyTrendChart';
afterEach(cleanup);
it('sorts original periods without deleting missing or zero observations', () => {
  expect(energyObservations([{ period: '2024', value: 2 }, { period: '2022', value: 0 }, { period: '2023', value: null }])).toEqual([
    { period: '2022', value: 0 }, { period: '2023', value: null }, { period: '2024', value: 2 },
  ]);
});
it('rejects interleaved series with duplicate reporting periods', () => {
  render(<EnergyTrendChart rows={[{ period: '2024-01', value: 400000 }, { period: '2024-01', value: 13000 }]} label="原油产量" unit="MBBL" frequency="月" />);
  expect(screen.getByRole('alert').textContent).toContain('重复报告期');
});
it('renders shared interactive chart with dates, units and frequency', () => {
  render(<EnergyTrendChart rows={[{ period: '2023', value: 20 }, { period: '2024', value: 30 }]} label="一次能源总量" unit="MTOE" frequency="年度" />);
  expect(screen.getByText('一次能源总量（MTOE）')).toBeTruthy();
  expect(screen.getByRole('button', { name: '数据表' })).toBeTruthy();
  expect(screen.getByText(/EIA · 年度/)).toBeTruthy();
});
