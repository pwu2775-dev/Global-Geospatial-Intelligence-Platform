/**
 * 目标详情卡：展示 /bodies/{id} 的公开事实表参数与位置可用性。
 * 数字 id（行星/月球/Horizons 航天器）可定位；其余为目录条目，如实说明。
 */
import { useEffect, useRef, useState } from "react";
import apiClient from "../../api/client";
import type { BodyDetail } from "./solarTypes";
import { formatDistance, type DistanceUnit } from "./solarFormat";
import { describeSeparation } from "./SolarTools";
import { AU_KM } from "./solarKepler";

const TYPE_LABEL: Record<string, string> = {
  planet: "行星", moon: "卫星", dwarf: "矮行星", asteroid: "小行星",
  comet: "彗星", spacecraft: "航天器",
};

const num = (value: number | undefined, unit: string) =>
  typeof value === "number" ? `${value.toLocaleString("zh-CN")} ${unit}` : null;

export interface SolarDetailCardProps {
  bodyId: string;
  onClose: () => void;
  onSurface?: () => void;
  visualNote?: string;
  units?: DistanceUnit;
  /** 当前模拟时刻的日心距 / 地心距（AU）；目标暂无位置时返回 null。 */
  liveRange?: (id: number) => { sunAu: number; earthAu: number | null } | null;
  onMeasure?: () => void;
}

function LiveRange({ id, units, liveRange }: { id: number; units: DistanceUnit; liveRange: NonNullable<SolarDetailCardProps["liveRange"]> }) {
  const [value, setValue] = useState(() => liveRange(id));
  const getter = useRef(liveRange); getter.current = liveRange;
  useEffect(() => {
    const tick = () => setValue(getter.current(id));
    tick();
    const timer = window.setInterval(tick, 400);
    return () => window.clearInterval(timer);
  }, [id]);
  if (!value) return null;
  return (
    <dl className="solar-detail-live">
      <div><dt>距太阳</dt><dd>{formatDistance(value.sunAu, units, 4)}</dd></div>
      {value.earthAu !== null && <div><dt>距地球</dt><dd>{formatDistance(value.earthAu, units, 4)}</dd></div>}
      {value.earthAu !== null && <div><dt>至地球光行时</dt><dd>{describeSeparation(value.earthAu * AU_KM).light}</dd></div>}
    </dl>
  );
}

export function useBodyDetail(bodyId: string | null) {
  const [detail, setDetail] = useState<BodyDetail | null>(null);
  const [error, setError] = useState(false);
  const [revision,setRevision] = useState(0);
  useEffect(() => {
    setDetail(null); setError(false);
    if (!bodyId) return;
    const controller = new AbortController();
    apiClient.get<BodyDetail>(`/space/solar-system/bodies/${encodeURIComponent(bodyId)}`, { signal: controller.signal })
      .then(r => { if (!controller.signal.aborted) setDetail(r.data); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [bodyId,revision]);
  return { detail, error, retry:()=>setRevision(n=>n+1) };
}

interface CraftElements { inclination_deg: number; eccentricity: number; ref_plane: string; source: string }

/** 航天器（Horizons id）的瞬时轨道根数：倾角、偏心率；取不到时静默不显示。 */
function useCraftElements(bodyId: string | null) {
  const [elements, setElements] = useState<CraftElements | null>(null);
  useEffect(() => {
    setElements(null);
    // 负的 Horizons id；行星周围卫星的合成 id（≤ -8000000）由卫星详情卡负责
    if (!bodyId || !/^-\d+$/.test(bodyId) || Number(bodyId) <= -8_000_000 || Number(bodyId) === -100000) return;
    const controller = new AbortController();
    apiClient.get<CraftElements>(`/space/solar-system/spacecraft/${bodyId}/orbit-elements`, { signal: controller.signal, timeout: 45000 })
      .then(r => { if (!controller.signal.aborted) setElements(r.data); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [bodyId]);
  return elements;
}

export default function SolarDetailCard({ bodyId, onClose, onSurface, visualNote, units = "au", liveRange, onMeasure }: SolarDetailCardProps) {
  const { detail, error, retry } = useBodyDetail(bodyId);
  const craftElements = useCraftElements(bodyId);
  const rows: string[] = [];
  if (detail) {
    const label = TYPE_LABEL[detail.type ?? ""] ?? null;
    if (label) rows.push(label);
    if (detail.parent) rows.push(`绕 ${detail.parent}`);
    const radius = num(detail.radius_km ?? undefined, "km");
    if (radius) rows.push(`半径 ${radius}`);
    const day = num(detail.day_hours, "小时");
    if (day) rows.push(`自转 ${day}`);
    if (detail.year_days) rows.push(`公转 ${detail.year_days.toLocaleString("zh-CN")} 天`);
    if (detail.period_years) rows.push(`公转周期约 ${detail.period_years} 年`);
    if (detail.moons) rows.push(`已知卫星 ${detail.moons} 颗`);
    // 目录天体（卫星 / 矮行星 / 小行星 / 彗星）：来自 JPL 轨道根数
    if (detail.elements && Number.isFinite(detail.elements.i)) {
      const plane = detail.elements.frame === "ECLIPJ2000" ? "黄道面" : "ICRF 赤道面";
      rows.push(`轨道倾角 ${detail.elements.i.toFixed(2)}°（相对${plane}）`);
    }
    if (craftElements) {
      rows.push(`轨道倾角 ${craftElements.inclination_deg.toFixed(2)}°（相对${craftElements.ref_plane}）`);
      rows.push(`偏心率 ${craftElements.eccentricity.toFixed(craftElements.eccentricity > 1 ? 3 : 4)}${craftElements.eccentricity > 1 ? "（逃逸轨迹）" : ""}`);
    }
    if (detail.status) rows.push(`状态：${detail.status}`);
  }
  return (
    <aside className="solar-detail-card" aria-label="目标详情">
      <button className="solar-detail-close" onClick={onClose} aria-label="关闭目标详情">✕</button>
      {error ? <p role="alert">目标档案读取失败。<button className="solar-inline-retry" onClick={retry}>重试</button></p> : !detail ? <p>正在读取目标档案…</p> : <>
        <h3>{detail.name}</h3>
        {detail.en && <small>{detail.en}</small>}
        {liveRange && /^-?\d+$/.test(bodyId) && <LiveRange id={Number(bodyId)} units={units} liveRange={liveRange} />}
        <ul>{rows.map(row => <li key={row}>{row}</li>)}</ul>
        {detail.note && <p className="solar-detail-note">{detail.note}</p>}
        <footer>{detail.available ? `位置可用 · ${detail.position_source}` : detail.position_source}</footer>
        {visualNote && <p className="solar-detail-note">{visualNote}</p>}
        {onMeasure && <button className="solar-detail-action" onClick={onMeasure}>测量与地球的距离</button>}
        {onSurface && <button className="solar-surface-link" onClick={onSurface}>探索高清表面 →</button>}
      </>}
    </aside>
  );
}
