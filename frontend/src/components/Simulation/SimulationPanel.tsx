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
    id: "nuclear", name: "核打击推演", ready: true, icon: Radiation,
    desc: "火球/冲击波/热辐射/早期核辐射/放射性沉降，结合实时风场与人口设施分布",
  },
  { id: "earthquake", name: "地震烈度推演", ready: true, icon: Mountain,
    desc: "震源参数 + 地表场地条件推算烈度分布与建筑易损性" },
  { id: "flood", name: "洪水淹没推演", ready: true, icon: CloudRain,
    desc: "基于高程网格推算淹没范围与受影响人口/设施" },
  { id: "tsunami", name: "海啸传播推演", ready: true, icon: Waves,
    desc: "海底地震激发的波传播时间与沿岸爬高" },
  { id: "wildfire", name: "野火蔓延推演", ready: true, icon: Flame,
    desc: "植被含水率 + 实时/历史风场驱动的椭圆火线推进" },
  { id: "storm", name: "风暴影响推演", ready: true, icon: Wind,
    desc: "热带气旋路径的风圈、风暴潮与降水影响范围" },
  { id: "evacuation", name: "人员疏散推演", ready: true, icon: LifeBuoy,
    desc: "疏散至广场/人防设施/火车站/机场或对外高速的耗时，结合实时/历史气象与人口" },
  { id: "utility", name: "供水供电异常推演", ready: true, icon: PlugZap,
    desc: "框选区域内发电站/水厂停运对医院/学校/工业/机场/地铁/铁路/港口/充电站/住宅的影响，结合 OSM 设施与电气化铁路廊道、WRI 电厂清单；可由台风/洪水/海啸等推演联动触发" },
  { id: "asteroid", name: "小行星撞击推演", ready: true, icon: Orbit,
    desc: "动能当量 + 空爆判定 + 冲击波/热辐射/成坑/喷出物/海啸/地震，进入轨迹与历史事件参考库，暴露人口与设施毁伤同核推演链路" },
];

const DETAIL: Record<string, { icon: typeof Radiation; name: string; Panel: React.ComponentType }> = {
  nuclear: { icon: Radiation, name: "核打击推演", Panel: NuclearPanel },
  earthquake: { icon: Mountain, name: "地震烈度推演", Panel: EarthquakePanel },
  flood: { icon: CloudRain, name: "洪水淹没推演", Panel: FloodPanel },
  tsunami: { icon: Waves, name: "海啸传播推演", Panel: TsunamiPanel },
  wildfire: { icon: Flame, name: "野火蔓延推演", Panel: WildfirePanel },
  storm: { icon: Wind, name: "风暴影响推演", Panel: StormPanel },
  evacuation: { icon: LifeBuoy, name: "人员疏散推演", Panel: EvacuationPanel },
  utility: { icon: PlugZap, name: "供水供电异常推演", Panel: UtilityPanel },
  asteroid: { icon: Orbit, name: "小行星撞击推演", Panel: AsteroidPanel },
};

export default function SimulationPanel() {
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
          <span style={{ fontFamily: "var(--font-mono)" }}>←</span> 返回推演列表
        </button>
        <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 8 }}>
          <Icon size={12} strokeWidth={1.8} />{name}
        </div>
        <Panel />
      </div>
    );
  }

  return (
    <div>
      <div style={{ fontSize: 10.5, color: "var(--text-3)", lineHeight: 1.75, marginBottom: 12 }}>
        对假设事件做后果建模：在地图上选取作用点，接入该点的实时/历史气象、地形高程、
        基础设施与人口分布，按公开的效应模型算出影响范围并落图。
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
              {e.name}
              {!e.ready && (
                <span style={{ fontSize: 8, letterSpacing: "0.06em", color: "var(--text-3)", border: "1px solid var(--border-2)", padding: "0 3px" }}>
                  规划中
                </span>
              )}
            </div>
            <div style={{ fontSize: 9.5, color: "var(--text-3)", lineHeight: 1.55, marginTop: 2 }}>{e.desc}</div>
          </div>
        </button>
      ))}
    </div>
  );
}
