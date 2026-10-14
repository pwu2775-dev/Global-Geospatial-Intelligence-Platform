import { expect, it } from 'vitest';
import { initialFlight, ZERO_INPUT } from './model';
import { initialGround, runwayOption, runwayPosition, runwayStep, type RunwayRecord } from './runway';
const record: RunwayRecord = { le: '36', he: '18', closed: false, surface: 'ASP', width_ft: 150, length_ft: 6562,
  le_latitude_deg: 0, le_longitude_deg: 0, he_latitude_deg: .018, he_longitude_deg: 0,
  le_heading_degT: 0, he_heading_degT: 180, le_elevation_ft: 0, he_elevation_ft: 0, le_displaced_threshold_ft: 300 };
const runway = runwayOption(record, 'le', 'TEST')!;
it('preserves true north and displacement, rejects closed/missing geometry', () => {
  expect(runway.heading).toBe(0); expect(runway.displaced).toBeCloseTo(91.44);
  expect(runwayOption({ ...record, closed: true }, 'le', 'TEST')).toBeNull();
  expect(runwayOption({ ...record, le_heading_degT: null }, 'le', 'TEST')).toBeNull();
  expect(runwayOption({ ...record, le_heading_degT: 90 }, 'le', 'TEST')).toBeNull();
});
it('accelerates from rest, rotates and leaves the runway using lift', () => {
  let s = initialGround(runway, 'prop', () => 0);
  expect(s.speed).toBe(0); expect(s.ground).toBe(true);
  for (let i = 0; i < 3600 && s.ground && !s.incident; i++) s = runwayStep(s, { ...ZERO_INPUT, throttle: 1, pitch: 1 }, 'prop', runway, () => 0, 1 / 60);
  expect(s.incident).toBeUndefined(); expect(s.ground).toBe(false); expect(s.climb).toBeGreaterThan(0);
  for (let i = 0; i < 1200 && !s.incident; i++) s = runwayStep(s, ZERO_INPUT, 'prop', runway, () => 0, 1 / 60);
  expect(s.incident).toBeUndefined(); expect(s.ground).toBe(false); expect(s.altitude).toBeGreaterThan(12);
});
it('brakes on the ground without reversing', () => {
  let s = { ...initialGround(runway, 'prop', () => 0), speed: 15 };
  for (let i = 0; i < 300; i++) s = runwayStep(s, { ...ZERO_INPUT, brake: true }, 'prop', runway, () => 0, 1 / 60);
  expect(s.speed).toBe(0); expect(s.ground).toBe(true);
});
it('recognizes safe touchdown and rejects gear-up or hard landing', () => {
  const s = { ...initialFlight(0, .004, 2.005, 0, 'prop'), speed: 45, pitch: .02, gamma: -.02, climb: -.9, gear: true };
  const land = runwayStep(s, ZERO_INPUT, 'prop', runway, () => 0, 1 / 60);
  expect(land.ground).toBe(true); expect(land.altitude).toBe(2); expect(land.speed).toBeGreaterThan(0);
  expect(runwayStep({ ...s, gear: false }, ZERO_INPUT, 'prop', runway, () => 0, 1 / 60).incident).toBeTruthy();
  expect(runwayStep({ ...s, gamma: -.3 }, ZERO_INPUT, 'prop', runway, () => 0, 1 / 60).incident).toBeTruthy();
});
it('rejects touchdown before displaced threshold and catches a runway overrun', () => {
  const s = { ...initialFlight(0, .0001, 2.005, 0, 'prop'), speed: 45, pitch: .02, gamma: -.02, gear: true };
  expect(runwayStep(s, ZERO_INPUT, 'prop', runway, () => 0, 1 / 60).incident).toBeTruthy();
  const end = { ...initialGround(runway, 'prop', () => 0), lat: .0179999, speed: 30 };
  expect(runwayStep(end, ZERO_INPUT, 'prop', runway, () => 0, 1 / 60).incident).toContain('冲出');
  expect(runwayPosition(end, runway).along).toBeGreaterThan(runway.length - 1);
});
