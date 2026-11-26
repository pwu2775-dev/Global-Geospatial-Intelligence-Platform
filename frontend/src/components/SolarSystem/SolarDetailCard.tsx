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
import { useLanguage } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { SOLAR_DETAIL_TEXT, SOLAR_WS_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";

const TYPE_KEY: Record<string, string> = {
  planet: "typePlanet", moon: "typeMoon", dwarf: "typeDwarf", asteroid: "typeAsteroid",
  comet: "typeComet", spacecraft: "typeSpacecraft",
};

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
  const t = useCatalog(SOLAR_DETAIL_TEXT, "solarSystemWorkspace");
  const language = useLanguage();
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
      <div><dt>{t("liveSun")}</dt><dd>{formatDistance(value.sunAu, units, 4)}</dd></div>
      {value.earthAu !== null && <div><dt>{t("liveEarth")}</dt><dd>{formatDistance(value.earthAu, units, 4)}</dd></div>}
      {value.earthAu !== null && <div><dt>{t("lightTime")}</dt><dd>{describeSeparation(value.earthAu * AU_KM, language).light}</dd></div>}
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
  const language = useLanguage();
  const t = useCatalog(SOLAR_DETAIL_TEXT, "solarSystemWorkspace");
  const ws = useCatalog(SOLAR_WS_TEXT, "solarSystemWorkspace");
  const { detail, error, retry } = useBodyDetail(bodyId);
  const craftElements = useCraftElements(bodyId);
  const rows: string[] = [];
  if (detail) {
    const typeKey = TYPE_KEY[detail.type ?? ""];
    if (typeKey) rows.push(t(typeKey));
    if (detail.parent) rows.push(t("orbitsParent", { p: detail.parent }));
    if (typeof detail.radius_km === "number") rows.push(t("radiusKm", { v: detail.radius_km.toLocaleString(language) }));
    if (typeof detail.day_hours === "number") rows.push(t("rotationHours", { v: detail.day_hours.toLocaleString(language) }));
    if (detail.year_days) rows.push(t("yearDays", { n: detail.year_days.toLocaleString(language) }));
    if (detail.period_years) rows.push(t("periodYears", { n: detail.period_years }));
    if (detail.moons) rows.push(t("moonsCount", { n: detail.moons }));
    // 目录天体（卫星 / 矮行星 / 小行星 / 彗星）：来自 JPL 轨道根数
    if (detail.elements && Number.isFinite(detail.elements.i)) {
      const plane = detail.elements.frame === "ECLIPJ2000" ? t("planeEcliptic") : t("planeIcrf");
      rows.push(t("inclination", { deg: detail.elements.i.toFixed(2), plane }));
    }
    if (craftElements) {
      rows.push(t("inclination", { deg: craftElements.inclination_deg.toFixed(2), plane: craftElements.ref_plane }));
      rows.push(`${t("eccentricity", { e: craftElements.eccentricity.toFixed(craftElements.eccentricity > 1 ? 3 : 4) })}${craftElements.eccentricity > 1 ? t("escape") : ""}`);
    }
    if (detail.status) rows.push(t("statusLabel", { s: detail.status }));
  }
  return (
    <aside className="solar-detail-card" aria-label={t("ariaCard")}>
      <button className="solar-detail-close" onClick={onClose} aria-label={t("ariaClose")}>✕</button>
      {error ? <p role="alert">{t("loadError")}<button className="solar-inline-retry" onClick={retry}>{ws("retry")}</button></p> : !detail ? <p>{t("loading")}</p> : <>
        <h3>{detail.name}</h3>
        {detail.en && <small>{detail.en}</small>}
        {liveRange && /^-?\d+$/.test(bodyId) && <LiveRange id={Number(bodyId)} units={units} liveRange={liveRange} />}
        <ul>{rows.map(row => <li key={row}>{row}</li>)}</ul>
        {detail.note && <p className="solar-detail-note">{detail.note}</p>}
        <footer>{detail.available ? t("footerAvailable", { s: detail.position_source }) : detail.position_source}</footer>
        {visualNote && <p className="solar-detail-note">{visualNote}</p>}
        {onMeasure && <button className="solar-detail-action" onClick={onMeasure}>{t("btnMeasure")}</button>}
        {onSurface && <button className="solar-surface-link" onClick={onSurface}>{t("btnSurface")}</button>}
      </>}
    </aside>
  );
}
