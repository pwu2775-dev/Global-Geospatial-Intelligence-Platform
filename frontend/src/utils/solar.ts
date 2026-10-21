import { subsolarInfo } from './subsolar';
export function daylightHours(lat: number, declination: number) {
  const r = Math.PI / 180, p = lat * r, d = declination * r;
  const a = Math.sin(-.833 * r) - Math.sin(p) * Math.sin(d), b = Math.cos(p) * Math.cos(d);
  if (Math.abs(b) < 1e-10) return a < 0 ? 24 : 0;
  const c = a / b; return c <= -1 ? 24 : c >= 1 ? 0 : Math.acos(c) * 24 / Math.PI;
}
export function solarElevation(lat: number, lon: number, timestamp: number) {
  const sun = subsolarInfo(timestamp), r = Math.PI / 180;
  return Math.asin(Math.max(-1, Math.min(1, Math.sin(lat*r)*Math.sin(sun.lat*r)+Math.cos(lat*r)*Math.cos(sun.lat*r)*Math.cos((lon-sun.lon)*r)))) / r;
}
export function annualDaylight(year: number, lat: number) {
  const rows: { period: string; value: number }[] = [];
  for (let t=Date.UTC(year,0,1,12); new Date(t).getUTCFullYear()===year; t+=86400000) {
    rows.push({ period:new Date(t).toISOString().slice(0,10), value:daylightHours(lat,subsolarInfo(t).lat) });
  }
  return rows;
}
export function solarCsv(rows: Record<string, unknown>[]) {
  const keys = [...new Set(rows.flatMap(Object.keys))];
  const cell = (v: unknown) => { let s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); if (typeof v === 'string' && /^[=+@-]/.test(s)) s = "'"+s; return '"'+s.replaceAll('"','""')+'"'; };
  return '\ufeff'+[keys.map(cell).join(','), ...rows.map(r=>keys.map(k=>cell(r[k])).join(','))].join('\r\n');
}
