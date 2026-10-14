import { beforeEach, describe, expect, it } from 'vitest';
import { useThematicStore, thematicColor } from './thematicStore';
import { useMapStore } from './mapStore';
describe('economic production map link', () => {
  beforeEach(() => useThematicStore.setState({ active: 'economy', economy: { country: 'CHN', indicator: 'gdp', year: '2024', comparison: [] } }));
  it('map selection is shared, comparison is unique and capped', () => {
    useThematicStore.getState().pick('USA', false);
    expect(useThematicStore.getState().economy.country).toBe('USA');
    for (const code of ['CHN', 'USA', 'DEU', 'JPN', 'GBR', 'FRA']) useThematicStore.getState().pick(code, true);
    expect(useThematicStore.getState().economy.comparison).toHaveLength(5);
    useThematicStore.getState().pick('USA', true);
    expect(useThematicStore.getState().economy.comparison).not.toContain('USA');
  });
  it('does not mutate existing layer or base map settings', () => {
    const before = useMapStore.getState();
    useThematicStore.getState().select('economy', { year: '2020', indicator: 'growth' });
    useThematicStore.setState({ active: null });
    expect(useMapStore.getState()).toBe(before);
  });
  it('missing and zero are distinct and equal ranges remain valid', () => {
    expect(thematicColor(null, 0, 0)).toBe('#87939e');
    expect(thematicColor(0, 0, 0)).not.toBe('#87939e');
    expect(thematicColor(0, 0, 0)).not.toContain('NaN');
  });
});
