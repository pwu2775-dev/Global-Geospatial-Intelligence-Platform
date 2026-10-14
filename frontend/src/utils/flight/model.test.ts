import { expect, it } from 'vitest';
import { initialFlight, advanceFlight, stepFlight, ZERO_INPUT } from './model';
it('flies level at trimmed cruise and distinguishes throttle from velocity', () => {
  const s = initialFlight(114, 22, 1000, 90, 'prop');
  let out = s;
  for (let i = 0; i < 600; i++) out = stepFlight(out, ZERO_INPUT, 'prop');
  expect(out.lon).toBeGreaterThan(s.lon); expect(Math.abs(out.altitude - 1000)).toBeLessThan(1);
  expect(stepFlight(s, { ...ZERO_INPUT, throttle: 1 }, 'prop').throttle).toBeGreaterThan(s.throttle);
});
it('same inputs yield same physics at 30 and 60 rendering fps', () => {
  const run = (fps: number) => { let state = initialFlight(0, 0, 1000, 0, 'prop'), remainder = 0;
    for (let i = 0; i < fps * 3; i++) ({ state, remainder } = advanceFlight(state, { ...ZERO_INPUT, roll: .2 }, 'prop', 1 / fps, remainder));
    return state;
  };
  expect(run(30).heading).toBeCloseTo(run(60).heading, 8);
  expect(run(60).heading).toBeGreaterThan(0);
});
it('wraps the date line and caps background time catch-up', () => {
  const s = initialFlight(179.99999, 0, 1000, 90, 'jet');
  const out = advanceFlight(s, ZERO_INPUT, 'jet', 100).state;
  expect(out.lon).toBeLessThan(0); expect(out.lon).toBeGreaterThan(-180);
  expect(() => stepFlight(s, ZERO_INPUT, 'jet', Infinity)).toThrow();
});
