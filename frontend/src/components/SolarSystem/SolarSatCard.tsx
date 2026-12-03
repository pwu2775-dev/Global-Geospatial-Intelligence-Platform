/** 行星周围人造天体（空间站 / 卫星 / 轨道器）的详情卡：实时高度与速度来自当前模拟时刻的状态向量。 */
import { useEffect, useRef, useState } from "react";
import { type OrbitalSat, type SatInfo } from "./solarOrbitalSats";
import { bodyName, type DistanceUnit } from "./solarFormat";
import { useLanguage } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { SOLAR_SAT_TEXT } from "../../i18n/catalogs/solarSystemWorkspaceUi";

export interface SolarSatCardProps {
  sat: OrbitalSat;
  info: () => SatInfo | undefined;
  units?: DistanceUnit;
  onClose: () => void;
  /** 月球 / 火星轨道器：切到该天体的表面模式查看星下点轨迹。 */
  onSurface?: () => void;
  onFocusParent?: () => void;
}

export default function SolarSatCard({ sat, info, onClose, onSurface, onFocusParent }: SolarSatCardProps) {
  const language = useLanguage();
  const t = useCatalog(SOLAR_SAT_TEXT, "solarSystemWorkspace");
  const parentName = bodyName(sat.parentId, language, sat.parentName);
  const [live, setLive] = useState(() => info());
  const getter = useRef(info); getter.current = info;
  useEffect(() => {
    const tick = () => setLive(getter.current());
    tick();
    const timer = window.setInterval(tick, 400);
    return () => window.clearInterval(timer);
  }, [sat.id]);
  const minutes = (m: number) =>
    m >= 120
      ? `${(m / 60).toFixed(m >= 600 ? 1 : 2)}${t("hoursSuffix")}`
      : `${m.toFixed(1)}${t("minutesSuffix")}`;
  const kindKey = sat.kind in SOLAR_SAT_TEXT ? `kind${sat.kind.charAt(0).toUpperCase()}${sat.kind.slice(1)}` : null;
  const kindLabel = kindKey ? t(kindKey) : sat.kind;
  return (
    <aside className="solar-detail-card" aria-label={t("ariaCard")}>
      <button className="solar-detail-close" onClick={onClose} aria-label={t("ariaClose")}>✕</button>
      <h3>{sat.name}</h3>
      {sat.en && <small>{sat.en}</small>}
      {live ? (
        <dl className="solar-detail-live">
          <div><dt>{t("altKm")}</dt><dd>{Math.round(live.altKm).toLocaleString(language)} km</dd></div>
          <div><dt>{t("speed")}</dt><dd>{live.speedKmS.toFixed(2)} km/s</dd></div>
          {live.inclinationDeg !== null && <div><dt>{t("inclination")}</dt><dd>{live.inclinationDeg.toFixed(2)}°</dd></div>}
        </dl>
      ) : <p className="solar-detail-note">{t("noData")}</p>}
      <ul>
        <li>{kindLabel}</li>
        <li>{t("orbitsParent", { p: parentName, t: minutes(sat.periodMin) })}</li>
        <li>{sat.meanInclinationDeg !== undefined ? t("inclMean", { p: parentName }) : t("inclInstant", { p: parentName })}</li>
        <li>{t("agencyLabel", { v: `${sat.agency}${sat.country ? `（${sat.country}）` : ""}` })}</li>
      </ul>
      <footer>{sat.source}{sat.hasModel ? t("modelCredit") : ""}</footer>
      {!sat.hasModel && <p className="solar-detail-note">{t("noModel")}</p>}
      <p className="solar-detail-note">{t("dataNote")}</p>
      {onFocusParent && <button className="solar-detail-action" onClick={onFocusParent}>{t("btnFly", { p: parentName })}</button>}
      {onSurface && <button className="solar-surface-link" onClick={onSurface}>{t("btnSurface", { p: parentName })}</button>}
    </aside>
  );
}
