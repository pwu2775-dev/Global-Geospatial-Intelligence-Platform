import { useEffect, useMemo, useRef, useState } from 'react';
import { getIntradayStatus, getIntradayQuote, getIntradaySeries, type IntradayStatus, type IntradayQuote, type IntradaySeries } from '../../api/forexIntraday';
import { MacroTrendChart } from '../Macro/MacroCharts';

export default function ForexIntradayPanel({ base, quote, onOpenKeys, large }: { base: string; quote: string; onOpenKeys?: () => void; large?: boolean }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<IntradayStatus | null>(null);
  const [data, setData] = useState<{ quote: IntradayQuote; series: IntradaySeries } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const chartTimes = useMemo(() => data?.series.bars.map(b => b.time) ?? [], [data]);
  const chartValues = useMemo(() => data?.series.bars.map(b => b.close) ?? [], [data]);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    request.current?.abort(); setData(null); setBusy(false); setError('');
    if (!open) return;
    const controller = new AbortController(); request.current = controller;
    getIntradayStatus(controller.signal).then(setStatus).catch(() => { if (!controller.signal.aborted) setError('分钟行情状态读取失败'); });
    return () => controller.abort();
  }, [base, quote, open]);
  async function load() {
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    setBusy(true); setError(''); setData(null);
    try {
      const q = await getIntradayQuote(base, quote, controller.signal);
      const series = await getIntradaySeries(base, quote, controller.signal);
      if (!controller.signal.aborted) setData({ quote: q, series });
    } catch { if (!controller.signal.aborted) setError('分钟行情不可用：请检查密钥、币对套餐支持或额度。未使用每日参考价代替。'); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }
  return <section className="fx-intraday"><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>分钟行情（可选） {open ? '收起' : '展开'}</button>{open && <>
    <p className="fx-muted">Twelve Data · 按需请求，可能受市场休市、套餐覆盖与额度影响；再分发权限须由账户确认。当前币对 {base}/{quote}。</p>
    {status && !status.configured && <p>配置 Twelve Data 密钥可用分钟行情。{onOpenKeys && <button type="button" onClick={onOpenKeys}>打开密钥管理</button>}</p>}
    {status?.configured && <button type="button" disabled={busy || base === quote} onClick={load}>{busy ? '加载中…' : '手动加载报价与5分钟图'}</button>}
    {error && <p role="alert">{error}</p>}
    {data && <><p>报价：{data.quote.rate ?? '—'} {quote} / 1 {base} · 上游时间：{data.quote.as_of ?? '未知'}（UTC）</p><MacroTrendChart times={chartTimes} values={chartValues} tickFormatter={time => time.replace("T", " ").slice(5, 16)} label={`${base}/${quote} 5分钟收盘价`} unit={`${quote} / 1 ${base}`} source="Twelve Data · UTC · 最多100根行情柱" large={large} /></>}
  </>}</section>;
}
