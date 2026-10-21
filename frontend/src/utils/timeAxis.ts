/** Compact axis labels only; raw periods remain untouched for tooltips, tables and selection. */
function defaultLabel(period: string, first: string, last: string) {
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(period)) {
    const span = Date.parse(last) - Date.parse(first);
    if (Number.isFinite(span) && span <= 48 * 3600000) {
      return first.slice(0,10) === last.slice(0,10) ? period.slice(11,16) : `${period.slice(5,10)} ${period.slice(11,16)}`;
    }
    return first.slice(0,4) === last.slice(0,4) ? period.slice(5,10) : period.slice(0,10);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(period) && first.slice(0,4)===last.slice(0,4)) return period.slice(5);
  return period;
}
// Conservative widths for 10px tabular numerals; leave extra space for the endpoint anchors.
const textWidth = (text: string) => Array.from(text).reduce((n,c)=>n+(c.charCodeAt(0)>255?11:7),0);
function shorten(label: string, limit: number) {
  if(textWidth(label)<=limit)return label;
  const letters=Array.from(label);
  while(letters.length && textWidth(letters.join('')+'…')>limit)letters.pop();
  return letters.join('')+'…';
}
export function timeAxisTicks(times: string[], start: number, end: number, plotWidth: number, formatter?: (period:string)=>string) {
  if(!times.length || end<start)return [];
  start=Math.max(0,start);end=Math.min(times.length-1,end);
  const labels=times.slice(start,end+1).map(t=>shorten(formatter?formatter(t):defaultLabel(t,times[start],times[end]),Math.max(12,plotWidth/2-8)));
  const widest=Math.max(...labels.map(textWidth));
  const count=Math.min(labels.length,Math.max(2,Math.floor(plotWidth/Math.max(70,widest*1.5+16))+1));
  return Array.from({length:count},(_,n)=>{
    const index=count===1?start:Math.round(start+(end-start)*n/(count-1));
    const label=labels[index-start],width=textWidth(label),x=end===start?0:(index-start)/(end-start)*plotWidth;
    const anchor=n===0?'start' as const:n===count-1?'end' as const:'middle' as const;
    const left=anchor==='start'?x:anchor==='end'?x-width:x-width/2;
    return {index,label,anchor,left,right:left+width};
  });
}
