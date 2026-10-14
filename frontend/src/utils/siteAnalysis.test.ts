import { describe, expect, it } from 'vitest';
import { analyzeSite } from './siteAnalysis';
const bbox: [number, number, number, number] = [0, 0, .002, .002];
describe('site terrain analysis', () => {
  it('flat ground has zero slope, no aspect, and exact horizontal-plane volume', () => {
    const r = analyzeSite([[10, 10], [10, 10]], bbox, 8);
    expect(r.cells[0].slope).toBe(0);
    expect(r.cells[0].aspect).toBeNull();
    expect(r.cut).toBeCloseTo(r.area * 2, 5);
    expect(r.fill).toBe(0);
  });
  it('east-rising terrain faces west and north-rising terrain faces south', () => {
    expect(analyzeSite([[0, 10], [0, 10]], bbox, 0).cells[0].aspect).toBeCloseTo(270);
    expect(analyzeSite([[0, 0], [10, 10]], bbox, 0).cells[0].aspect).toBeCloseTo(180);
  });
  it('splits mixed cut and fill instead of cancelling them before integration', () => {
    const r = analyzeSite([[-2, 2], [-2, 2]], bbox, 0);
    expect(r.cut).toBeCloseTo(r.area * .5, 4);
    expect(r.fill).toBeCloseTo(r.cut, 4);
  });
  it('missing cells are excluded rather than treated as zero', () => {
    const r = analyzeSite([[null, 1, 1], [1, 1, 1]], bbox, 0);
    expect(r.cells).toHaveLength(1);
    expect(r.missing).toBe(1);
  });
  it('rejects oversize, nonfinite and malformed input', () => {
    expect(() => analyzeSite([[1, 1], [1, 1]], [0, 0, 2, 2], 0)).toThrow();
    expect(() => analyzeSite([[1], [1, 1]], bbox, 0)).toThrow();
    expect(() => analyzeSite([[1, 1], [1, 1]], bbox, NaN)).toThrow();
  });
});
