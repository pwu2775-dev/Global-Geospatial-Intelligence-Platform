import { expect,it } from 'vitest';
import { timeAxisTicks } from './timeAxis';
const times=Array.from({length:269},(_,i)=>new Date(Date.UTC(2026,9,20,14)+i*5*60000).toISOString());
it('abbreviates intraday UTC labels and keeps endpoint and interior bounds apart',()=>{
 for(const width of [202,322,700,1100]){
  const ticks=timeAxisTicks(times,0,times.length-1,width);
  expect(ticks[0].index).toBe(0);expect(ticks[ticks.length-1]!.index).toBe(268);
  expect(ticks.every(t=>!t.label.includes('T')&&!t.label.includes('2026'))).toBe(true);
  for(let i=1;i<ticks.length;i++)expect(ticks[i].left-ticks[i-1].right).toBeGreaterThanOrEqual(8);
 }
});
it('retains raw periods while handling zoomed ranges and annual labels',()=>{
 const ticks=timeAxisTicks(times,30,50,400);expect(ticks[0].index).toBe(30);expect(ticks[ticks.length-1]!.index).toBe(50);
 expect(timeAxisTicks(['2022','2023','2024'],0,2,400).map(t=>t.label)).toEqual(['2022','2023','2024']);
 expect(timeAxisTicks(['2024-01-01','2024-02-01'],0,1,400)[0].label).toBe('01-01');
});
it('handles a single observation and long custom formatters without overlapping',()=>{
 expect(timeAxisTicks([],0,-1,300)).toEqual([]);
 expect(timeAxisTicks(['2024'],0,0,300)).toHaveLength(1);
 const ticks=timeAxisTicks(times,0,268,202,()=> 'very long custom timestamp label');
 expect(ticks[ticks.length-1]!.left-ticks[0].right).toBeGreaterThanOrEqual(8);
 expect(ticks[0].label).toContain('…');
});
