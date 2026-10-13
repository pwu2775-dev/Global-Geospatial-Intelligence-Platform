/** Audit-friendly raw records. Display cropping must never change exported observations. */
export interface ExportProvenance {
 source?: string; source_url?: string; method_url?: string; source_code?: string; source_id?: number;
 source_last_updated?: string; source_checked_at?: string; dataset_version?: string; dataset_id?: string; note?: string;
 dataset?: {id?: string; version?: string; fetched_at?: string; sha256?: string};
}
export interface ExportPoint extends ExportProvenance {
 value: number | null; period: string | null; unit: string; status?: string;
 lower?: number | null; upper?: number | null; standard_error?: number | null;
 confidence_level?: number; uncertainty_status?: string;
}
export interface ExportSeries extends ExportProvenance {
 time: string[]; values: (number | null)[]; unit: string; status?: string;
 lower?: (number | null)[]; upper?: (number | null)[]; standard_errors?: (number | null)[];
 uncertainty_status?: string[];
}
export interface ExportComparison extends ExportProvenance {
 period: string | null;
 rows: (Omit<ExportPoint,'unit'> & {code: string; name: string; unit?: string})[];
}
interface ExportInput extends ExportProvenance {
 country: string; indicator: string; label: string; unit: string; requestedPeriod: string;
 version?: string; methodUrl?: string; point?: ExportPoint; series?: ExportSeries; comparison?: ExportComparison;
}
export function livelihoodExportRows(input: ExportInput): unknown[][] {
 const columns = ['record_type','country','country_name','indicator','label','requested_period','period','value','unit','status','lower','upper','standard_error','confidence_level','uncertainty_status','source','dataset_id','dataset_version','dataset_sha256','source_code','source_id','source_url','method_url','source_last_updated','source_checked_at','source_fetched_at','note'];
 const rows: unknown[][] = [columns];
 const append = (recordType: string, country: string, countryName: string | null, data: Partial<ExportPoint>, fallback: ExportProvenance = {}) => {
   const provenance = {...input,...fallback,...data};
   const record: Record<string, unknown> = {record_type:recordType,country,country_name:countryName,indicator:input.indicator,label:input.label,requested_period:input.requestedPeriod,period:data.period ?? null,value:data.value ?? null,unit:data.unit ?? input.unit,status:data.status ?? (data.value == null ? 'missing':'ok'),lower:data.lower ?? null,upper:data.upper ?? null,standard_error:data.standard_error ?? null,confidence_level:data.confidence_level ?? (data.lower != null && data.upper != null ? .9 : null),uncertainty_status:data.uncertainty_status ?? 'not_applicable',source:provenance.source,dataset_version:provenance.dataset_version ?? input.version ?? null,source_code:provenance.source_code,source_id:provenance.source_id,source_url:provenance.source_url,method_url:provenance.method_url ?? input.methodUrl,source_last_updated:provenance.source_last_updated,source_checked_at:provenance.source_checked_at,note:provenance.note};
   record.dataset_id = provenance.dataset_id ?? provenance.dataset?.id ?? null;
   record.dataset_version = provenance.dataset_version ?? provenance.dataset?.version ?? input.version ?? null;
   record.dataset_sha256 = provenance.dataset?.sha256 ?? null;
   record.source_fetched_at = provenance.dataset?.fetched_at ?? null;
   rows.push(columns.map(column=>record[column] ?? null));
 };
 if(input.point) append('snapshot',input.country,null,input.point);
 if(input.series) {
   const series=input.series;
   series.time.forEach((period,i)=>append('history',input.country,null,{value:series.values[i] ?? null,period,unit:series.unit,status:series.status === 'failed' ? 'failed' : series.values[i] == null ? 'missing':'ok',lower:series.lower?.[i],upper:series.upper?.[i],standard_error:series.standard_errors?.[i],uncertainty_status:series.uncertainty_status?.[i]},series));
 }
 if(input.comparison) input.comparison.rows.forEach(row=>append('comparison',row.code,row.name,{...row,period:input.comparison!.period,unit:row.unit ?? input.unit},input.comparison));
 return rows;
}
