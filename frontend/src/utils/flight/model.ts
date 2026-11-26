import { textOf } from '../../i18n/catalog';
import { P6D_FLIGHT_TEXT } from '../../i18n/catalogs/p6dFlight';
import { currentLanguage } from '../../i18n/store';
import type { Language } from '../../i18n/types';
/** Lightweight, subsonic fixed-wing exploration model. SI units, no real-aircraft claims. */
export type AircraftPreset = 'prop' | 'jet';
export const PRESETS = {
  prop: { name: '轻型螺旋桨', mass: 1100, wing: 16, thrust: 2300, cruise: 65, cd: .035, induced: .055 },
  jet: { name: '高速喷气', mass: 9000, wing: 28, thrust: 40000, cruise: 180, cd: .022, induced: .075 },
};
export function presetName(preset: AircraftPreset, lang?: Language): string {
  const id = preset === 'prop' ? 'presetProp' : 'presetJet';
  return textOf(lang ?? currentLanguage(), P6D_FLIGHT_TEXT[id], "p6dFlight", id);
}
export interface FlightState { lon: number; lat: number; altitude: number; speed: number; heading: number; pitch: number; roll: number; gamma: number; pitchRate: number; rollRate: number; throttle: number; climb: number; stall: boolean; ground?: boolean; gear?: boolean; flaps?: number; brake?: boolean; incident?: string; runwayRemaining?: number; crossTrack?: number }
export interface FlightInput { pitch: number; roll: number; rudder: number; throttle: number; assist: boolean; unlockRoll?: boolean; brake?: boolean }
export const ZERO_INPUT: FlightInput = { pitch: 0, roll: 0, rudder: 0, throttle: 0, assist: true };
const G = 9.80665, R = 6371000;
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
export const radians = (degrees: number) => degrees * Math.PI / 180;
export const degrees = (radians: number) => radians * 180 / Math.PI;
export const wrapLongitude = (lon: number) => ((lon + 180) % 360 + 360) % 360 - 180;
export function initialFlight(lon: number, lat: number, altitude: number, heading: number, preset: AircraftPreset): FlightState {
  if (![lon, lat, altitude, heading].every(Number.isFinite) || Math.abs(lat) > 80) throw Error('起点无效或超出 ±80° 范围');
  const p = PRESETS[preset], rho = 1.225 * Math.exp(-Math.max(-500, altitude) / 8500), q = .5 * rho * p.cruise ** 2;
  const cl = p.mass * G / (q * p.wing), trim = (cl - .2) / 5;
  return { lon: wrapLongitude(lon), lat, altitude, heading: ((heading % 360) + 360) % 360, speed: p.cruise, pitch: clamp(trim, -.1, .2), roll: 0, gamma: 0, pitchRate: 0, rollRate: 0,
    throttle: clamp(q * p.wing * (p.cd + .012 + p.induced * cl * cl) / p.thrust, .1, .95), climb: 0, stall: false, ground: false, gear: true, flaps: 0, brake: false };
}
export function stepFlight(s: FlightState, input: FlightInput, preset: AircraftPreset, dt = 1 / 60): FlightState {
  if (!(dt > 0 && dt <= .05) || !Object.values(s).every(v => typeof v !== 'number' || Number.isFinite(v)) || ![input.pitch, input.roll, input.rudder, input.throttle].every(Number.isFinite)) throw Error('飞行状态或时间步长无效');
  const p = PRESETS[preset], rho = 1.225 * Math.exp(-clamp(s.altitude, -500, 20000) / 8500);
  const pitchRate = s.pitchRate + (clamp(input.pitch, -1, 1) * .3 - s.pitchRate) * Math.min(1, dt * 5);
  const rollRate = s.rollRate + (clamp(input.roll, -1, 1) * .9 - (!input.unlockRoll && input.assist && input.roll === 0 ? s.roll * .8 : 0) - s.rollRate) * Math.min(1, dt * 5);
  const pitch = clamp(s.pitch + pitchRate * dt, radians(-65), radians(65));
  const rawRoll = s.roll + rollRate * dt, limit = radians(85);
  const roll = input.unlockRoll ? Math.atan2(Math.sin(rawRoll), Math.cos(rawRoll)) : Math.abs(s.roll) > limit
    ? s.roll + clamp(Math.sign(s.roll) * limit - s.roll, -.9 * dt, .9 * dt)
    : clamp(rawRoll, -limit, limit);
  const alpha = pitch - s.gamma;
  const flaps = clamp(s.flaps ?? 0, 0, 1), maxCl = 1.5 + .5 * flaps;
  let cl = clamp(.2 + 5 * alpha + .65 * flaps, -1.4, maxCl);
  if (Math.abs(alpha) > radians(16)) cl *= Math.max(.2, 1 - (Math.abs(alpha) - radians(16)) * 1.5);
  const q = .5 * rho * s.speed ** 2, lift = q * p.wing * cl, drag = q * p.wing * (p.cd + (s.gear !== false ? .012 : 0) + flaps * .08 + p.induced * cl ** 2 + (Math.abs(alpha) > .28 ? .2 : 0));
  const throttle = clamp(s.throttle + clamp(input.throttle, -1, 1) * dt * .25, 0, 1);
  const speed = clamp(s.speed + (p.thrust * throttle - drag - p.mass * G * Math.sin(s.gamma)) / p.mass * dt, 4, 450);
  const gamma = clamp(s.gamma + (lift * Math.cos(roll) / p.mass - G * Math.cos(s.gamma)) / Math.max(10, speed) * dt, radians(-80), radians(80));
  const yawRate = lift * Math.sin(roll) / (p.mass * Math.max(10, speed) * Math.max(.2, Math.cos(gamma))) + clamp(input.rudder, -1, 1) * .08;
  const heading = ((s.heading + degrees(yawRate * dt)) % 360 + 360) % 360;
  const climb = speed * Math.sin(gamma), horizontal = speed * Math.cos(gamma), angle = radians(heading);
  const lat = s.lat + degrees(horizontal * Math.cos(angle) * dt / R), lon = wrapLongitude(s.lon + degrees(horizontal * Math.sin(angle) * dt / (R * Math.max(.1, Math.cos(radians(s.lat))))));
  return { ...s, lon, lat, altitude: s.altitude + climb * dt, heading, speed, pitch, roll, gamma, pitchRate, rollRate, throttle, climb,
    stall: Math.abs(alpha) > radians(16) || speed < Math.sqrt(2 * p.mass * G / (rho * p.wing * maxCl)) };
}
export function advanceFlight(s: FlightState, input: FlightInput, preset: AircraftPreset, elapsed: number, remainder = 0, step = stepFlight) {
  if (!Number.isFinite(elapsed) || elapsed < 0) throw Error('无效时间');
  let accumulator = remainder + Math.min(elapsed, .1), state = s, steps = 0;
  while (accumulator >= 1 / 60 - 1e-12 && steps < 6) { state = step(state, input, preset, 1 / 60); accumulator -= 1 / 60; steps++; }
  return { state, remainder: Math.max(0, accumulator) };
}
export function ahead(s: Pick<FlightState, 'lon' | 'lat' | 'heading'>, meters: number) {
  const angle = radians(s.heading), lat = s.lat + degrees(meters * Math.cos(angle) / R);
  return { lon: wrapLongitude(s.lon + degrees(meters * Math.sin(angle) / (R * Math.max(.1, Math.cos(radians(s.lat)))))), lat };
}
