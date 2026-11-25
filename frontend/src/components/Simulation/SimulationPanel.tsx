/**
 * 「模拟」子菜单：各类灾害/事件推演的入口。
 *
 * 每一项推演都遵循同一套骨架——在地图上选一个作用点，接入该点的实时/历史
 * 地形、气象、基础设施与人口要素，再按公开的效应模型算出可落图的影响范围。
 * 目前已落地核打击推演；其余条目占位并明确标注状态，不做"看起来能点但没反应"
 * 的假入口。
 */

import { Radiation, Waves, Flame, Mountain, CloudRain, Wind, LifeBuoy, PlugZap, Orbit } from "lucide-react";
import { useSimulationStore, type SimKind } from "../../store/simulationStore";
import { useI18n } from "../../i18n";
import NuclearPanel from "./NuclearPanel";
import EarthquakePanel from "./EarthquakePanel";
import FloodPanel from "./FloodPanel";
import TsunamiPanel from "./TsunamiPanel";
import WildfirePanel from "./WildfirePanel";
import StormPanel from "./StormPanel";
import EvacuationPanel from "./EvacuationPanel";
import UtilityPanel from "./UtilityPanel";
import AsteroidPanel from "./AsteroidPanel";

type Entry = {
  id: SimKind | string;
  name: string;
  desc: string;
  icon: typeof Radiation;
  ready: boolean;
};

const ENTRIES: Entry[] = [
  {
    id: "nuclear", name: "sim.nuclear", ready: true, icon: Radiation,
    desc: "sim.nuclearDesc",
  },
  { id: "earthquake", name: "sim.earthquake", ready: true, icon: Mountain,
    desc: "sim.earthquakeDesc" },
  { id: "flood", name: "sim.flood", ready: true, icon: CloudRain,
    desc: "sim.floodDesc" },
  { id: "tsunami", name: "sim.tsunami", ready: true, icon: Waves,
    desc: "sim.tsunamiDesc" },
  { id: "wildfire", name: "sim.wildfire", ready: true, icon: Flame,
    desc: "sim.wildfireDesc" },
  { id: "storm", name: "sim.storm", ready: true, icon: Wind,
    desc: "sim.stormDesc" },
  { id: "evacuation", name: "sim.evacuation", ready: true, icon: LifeBuoy,
    desc: "sim.evacuationDesc" },
  { id: "utility", name: "sim.utility", ready: true, icon: PlugZap,
    desc: "sim.utilityDesc" },
  { id: "asteroid", name: "sim.asteroid", ready: true, icon: Orbit,
    desc: "sim.asteroidDesc" },
];

const DETAIL: Record<string, { icon: typeof Radiation; name: string; Panel: React.ComponentType }> = {
  nuclear: { icon: Radiation, name: "sim.nuclear", Panel: NuclearPanel },
  earthquake: { icon: Mountain, name: "sim.earthquake", Panel: EarthquakePanel },
  flood: { icon: CloudRain, name: "sim.flood", Panel: FloodPanel },
  tsunami: { icon: Waves, name: "sim.tsunami", Panel: TsunamiPanel },
  wildfire: { icon: Flame, name: "sim.wildfire", Panel: WildfirePanel },
  storm: { icon: Wind, name: "sim.storm", Panel: StormPanel },
  evacuation: { icon: LifeBuoy, name: "sim.evacuation", Panel: EvacuationPanel },
  utility: { icon: PlugZap, name: "sim.utility", Panel: UtilityPanel },
  asteroid: { icon: Orbit, name: "sim.asteroid", Panel: AsteroidPanel },
};

export default function SimulationPanel() {
  const { t } = useI18n();
  const activeSim = useSimulationStore((s) => s.activeSim);
  const setActiveSim = useSimulationStore((s) => s.setActiveSim);

  const detail = activeSim ? DETAIL[activeSim] : null;
  if (detail) {
    const { icon: Icon, name, Panel } = detail;
    return (
      <div>
        <button
          onClick={() => setActiveSim(null)}
          style={{
            display: "flex", alignItems: "center", gap: 6, width: "100%",
            padding: "6px 8px", marginBottom: 12, cursor: "pointer", fontSize: 11,
            border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)",
          }}
        >
          <span style={{ fontFamily: "var(--font-mono)" }}>←</span> {t("sim.back")}
        </button>
        <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 8 }}>
          <Icon size={12} strokeWidth={1.8} />{t(name as "sim.nuclear")}
        </div>
        <Panel />
      </div>
    );
  }

  return (
    <div>
      <div style={{ fontSize: 10.5, color: "var(--text-3)", lineHeight: 1.75, marginBottom: 12 }}>
        {t("sim.intro")}
      </div>
      {ENTRIES.map((e) => (
        <button
          key={e.id}
          disabled={!e.ready}
          onClick={() => e.ready && setActiveSim(e.id as SimKind)}
          style={{
            display: "flex", alignItems: "flex-start", gap: 9, width: "100%", textAlign: "left",
            padding: "9px 10px", marginBottom: 5, cursor: e.ready ? "pointer" : "not-allowed",
            border: `1px solid ${e.ready ? "var(--border)" : "var(--border-2)"}`,
            background: e.ready ? "var(--bg-2)" : "transparent",
            color: "inherit", opacity: e.ready ? 1 : 0.5,
          }}
        >
          <e.icon size={15} strokeWidth={1.6} style={{ flexShrink: 0, marginTop: 1, color: e.ready ? "var(--accent-hi)" : "var(--text-3)" }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, color: e.ready ? "var(--text-1)" : "var(--text-3)", display: "flex", alignItems: "center", gap: 6 }}>
              {t(e.name as "sim.nuclear")}
              {!e.ready && (
                <span style={{ fontSize: 8, letterSpacing: "0.06em", color: "var(--text-3)", border: "1px solid var(--border-2)", padding: "0 3px" }}>
                  {t("sim.planned")}
                </span>
              )}
            </div>
            <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.55, marginTop: 2 }}>{t(e.desc as "sim.nuclearDesc")}</div>
          </div>
        </button>
      ))}
    </div>
  );
}
