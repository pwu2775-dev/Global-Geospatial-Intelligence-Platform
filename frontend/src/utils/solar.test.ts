import { expect,it } from 'vitest';
import { annualDaylight,daylightHours,solarCsv,solarElevation } from './solar';
import { subsolarInfo } from './subsolar';
it('handles polar day/night and leap years without invalid values',()=>{
 expect(daylightHours(90,23.4)).toBe(24); expect(daylightHours(90,-23.4)).toBe(0);
 expect(annualDaylight(2024,22)).toHaveLength(366);
 expect(annualDaylight(2025,22)).toHaveLength(365);
});
it('calculates solar zenith at the existing subsolar point',()=>{
 const t=Date.UTC(2024,5,21,12),p=subsolarInfo(t);expect(solarElevation(p.lat,p.lon,t)).toBeCloseTo(90,4);
});
it('exports real CSV newlines, missing cells and safe spreadsheet text',()=>{
 const csv=solarCsv([{value:null,note:'=cmd()'},{value:3,note:'hello'}]);
 expect(csv.startsWith('\ufeff')).toBe(true);expect(csv).toContain('\r\n');expect(csv).toContain("'=cmd()");expect(csv).not.toContain('null');
});
