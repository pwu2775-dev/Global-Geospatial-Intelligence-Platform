import { expect, it } from 'vitest';
import { livelihoodExportRows } from './livelihoodExport';
const input = {country:'CHN',indicator:'rule_of_law',label:'法治',unit:'标准化估计',requestedPeriod:'latest',source:'WGI',version:'online',methodUrl:'https://example.org/method',source_code:'GOV_WGI_RL.EST',source_id:3};
it('exports every original history period, including all missing observations and legal zero', () => {
 const rows=livelihoodExportRows({...input,series:{time:['1960','1961','1962'],values:[null,0,null],unit:'标准化估计',status:'ok',lower:[null,-.2,null],upper:[null,.2,null],standard_errors:[null,.1,null],uncertainty_status:['missing','ok','failed'],source_last_updated:'2026-10-01',source_checked_at:'2026-10-14T00:00:00Z'}});
 const records=rows.slice(1).map(row=>Object.fromEntries(rows[0].map((field,i)=>[field,row[i]])));
 expect(records).toHaveLength(3); expect(records[0]).toMatchObject({record_type:'history',period:'1960',value:null,status:'missing'}); expect(records[1]).toMatchObject({value:0,status:'ok',standard_error:.1,source_id:3,source_code:'GOV_WGI_RL.EST'}); expect(records[2]).toMatchObject({value:null,uncertainty_status:'failed'});
 expect(records[1].source_checked_at).toBe('2026-10-14T00:00:00Z');
 const missing=livelihoodExportRows({...input,series:{time:['2000','2001'],values:[null,null],unit:'标准化估计',status:'missing'}});
 expect(missing).toHaveLength(3);
});
it('exports snapshot and actual common comparison year, row-specific status and provenance', () => {
 const rows=livelihoodExportRows({...input,point:{value:null,period:null,unit:input.unit,status:'failed'},comparison:{period:'2022',rows:[{code:'CHN',name:'中国',value:0,period:'2022',status:'ok',lower:-.2,upper:.2,standard_error:.1,uncertainty_status:'ok',source_last_updated:'2025-12-01'},{code:'USA',name:'美国',value:null,period:'2022',status:'missing',uncertainty_status:'missing'}]}});
 const records=rows.slice(1).map(row=>Object.fromEntries(rows[0].map((field,i)=>[field,row[i]])));
 expect(records[0]).toMatchObject({record_type:'snapshot',country:'CHN',value:null,status:'failed',period:null});
 expect(records[1]).toMatchObject({record_type:'comparison',country:'CHN',period:'2022',requested_period:'latest',value:0,lower:-.2,upper:.2,standard_error:.1,source_last_updated:'2025-12-01'});
 expect(records[2]).toMatchObject({country:'USA',period:'2022',value:null,status:'missing'});
});
