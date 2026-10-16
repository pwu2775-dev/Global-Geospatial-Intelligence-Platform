import { expect, it } from 'vitest';
import { assessTerrain } from './proximity';
import { initialFlight } from './model';
it('allows low flight above flat terrain and only warns about predicted approach', () => {
  const s = { ...initialFlight(0, 0, 50, 90, 'jet'), climb: -5 };
  const risk = assessTerrain(s, s, () => 0, 3.5);
  expect(risk.status).toBe('warning');
});
it('ignores high terrain behind and alongside the flight path', () => {
  const s = initialFlight(0, 0, 300, 90, 'jet');
  expect(assessTerrain(s, s, p => p.lon < -.001 || Math.abs(p.lat) > .001 ? 1500 : 0, 3.5).status).toBe('clear');
});
it('detects actual surface crossing along the movement segment', () => {
  const s = initialFlight(0, 0, 100, 90, 'jet');
  expect(assessTerrain(s, { ...s, altitude: 1 }, () => 0, 3.5).status).toBe('collision');
});
it('does not turn missing terrain into zero elevation', () => {
  const s = initialFlight(0, 0, 100, 90, 'jet');
  expect(assessTerrain(s, s, () => null, 3.5).status).toBe('unknown');
});
