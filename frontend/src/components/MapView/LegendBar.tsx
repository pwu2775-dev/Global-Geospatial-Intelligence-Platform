/** 图例栏 — 按激活图层动态显示（中文，无 Emoji）。 */

import { useState } from "react";
import { useMapStore } from "../../store/mapStore";

// 配置了该密钥时，温度/降水/云量/气压改用 OpenWeatherMap 官方栅格瓦片
// （temp_new/precipitation_new/...），不再走后端 /weather/grid 的按视口
// 归一化色阶——那套动态范围此时根本不适用，图例不能显示它。
// OWM 官方色阶未经我们验证，不在这里编造具体数值，只诚实标注来源。
const OWM_KEY = ((import.meta as any).env?.VITE_OPENWEATHER_API_KEY ?? "").trim();

/**
 * 天气热力图（温度/降水/云量/气压）的色阶范围由后端按当前视口数据动态
 * 归一化，不是固定量纲——同一种颜色在华北平原和撒哈拉沙漠代表的实际数值
 * 不一样。图例必须读实时范围，写死的数字会撒谎。
 */
function liveRange(
  weatherRanges: Record<string, [number, number]> | null,
  key: string,
  unit: string,
  digits = 0,
): [string, string] {
  // 只有走 OWM 官方瓦片的四种量（温度/降水/云量/气压）才受影响——风场
  // 一直是我们自己按视口取数渲染的粒子动画，不经过 OWM，实时范围照常适用。
  if (OWM_KEY && key !== "wind_speed") return ["OpenWeatherMap", "官方图层色阶"];
  const r = weatherRanges?.[key];
  if (!r) return ["—", "加载中…"];
  const [lo, hi] = r;
  return [`${lo.toFixed(digits)}${unit}`, `${hi.toFixed(digits)}${unit}`];
}

const WIND_STOPS = [
  "#111878","#0646c8","#0578ff","#14b4dc","#46dc96","#8cf050",
  "#dcf028","#ffbe00","#ff7800","#dc1e00","#a00050",
];
const TEMP_STOPS = [
  "#1428c8","#1478c8","#6496a0","#64c864","#ffffff","#ffff00",
  "#ff6400","#ff0000","#a00000",
];
const PRECIP_STOPS = ["#005adc","#6496ff","#ff00ff","#ff5500","#ff0000"];
const CLOUD_STOPS  = ["rgba(200,200,220,0.1)","rgba(200,205,230,0.55)","rgba(210,215,240,0.9)"];
const QUAKE_STOPS  = ["#f8d040","#f89020","#f8503a","#d0203a"];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.06em", color: "var(--text-2)", marginBottom: 3 }}>{title}</div>
      {children}
    </div>
  );
}
function Grad({ stops, labels }: { stops: string[]; labels: [string, string] }) {
  return (
    <>
      <div style={{ display: "flex", height: 6, overflow: "hidden", marginBottom: 2 }}>
        {stops.map((c, i) => <div key={i} style={{ flex: 1, background: c }} />)}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 8, color: "var(--text-3)" }}>
        <span>{labels[0]}</span><span>{labels[1]}</span>
      </div>
    </>
  );
}
function Item({ swatch, label }: { swatch: React.ReactNode; label: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10, color: "var(--text-2)", padding: "1px 0" }}>
      <span style={{ width: 12, display: "inline-flex", justifyContent: "center", flexShrink: 0 }}>{swatch}</span>
      <span>{label}</span>
    </div>
  );
}
const Dot = ({ c, stroke }: { c: string; stroke?: string }) =>
  <span style={{ width: 9, height: 9, borderRadius: "50%", background: c, border: stroke ? `1px solid ${stroke}` : "none", display: "inline-block" }} />;
const Bar = ({ c, dash }: { c: string; dash?: boolean }) =>
  <span style={{ width: 12, height: 0, borderTop: `2px ${dash ? "dashed" : "solid"} ${c}`, display: "inline-block" }} />;
const Plane = ({ c }: { c: string }) =>
  <svg width="10" height="10" viewBox="-8 -8 16 16"><path d="M0,-7 L1.5,-2.5 L7,2 L7,3.5 L1.5,2.5 L2.5,6.5 L0,6 L-2.5,6.5 L-1.5,2.5 L-7,3.5 L-7,2 L-1.5,-2.5 Z" fill={c} /></svg>;

export default function LegendBar() {
  const ids = useMapStore((s) => s.activeLayerIds);
  const weatherRanges = useMapStore((s) => s.weatherRanges);
  const [collapsed, setCollapsed] = useState(false);
  const has = (id: string) => ids.has(id);

  const sections: React.ReactNode[] = [];

  if (has("aircraft")) sections.push(
    <Section key="ac" title="航班高度">
      <Item swatch={<Plane c="#48a8d8" />} label="> 10 000 m" />
      <Item swatch={<Plane c="#38b888" />} label="5–10 000 m" />
      <Item swatch={<Plane c="#d8a840" />} label="2–5 000 m" />
      <Item swatch={<Plane c="#d87030" />} label="< 2 000 m" />
      <Item swatch={<Plane c="#d05030" />} label="地面" />
    </Section>);

  if (has("ships")) sections.push(
    <Section key="sh" title="船舶类型">
      <Item swatch={<Dot c="#48a8d8" />} label="货船" />
      <Item swatch={<Dot c="#d87030" />} label="油轮" />
      <Item swatch={<Dot c="#38c878" />} label="客船" />
      <Item swatch={<Dot c="#c0c040" />} label="渔船" />
      <Item swatch={<Dot c="#d04848" />} label="军用" />
    </Section>);

  if (has("mil-aircraft")) sections.push(
    <Section key="ma" title="军用航空器"><Item swatch={<span style={{ color: "#ffb020", fontSize: 12 }}>▲</span>} label="公开 ADS-B 军机" /></Section>);
  if (has("mil-bases")) sections.push(
    <Section key="mb" title="军事基地"><Item swatch={<Dot c="#d04030" stroke="#ff7a5a" />} label="主要军事基地" /></Section>);
  if (has("mil-nuclear")) sections.push(
    <Section key="mn" title="军事核设施"><Item swatch={<Dot c="#c060ff" stroke="#e0b0ff" />} label="核/武器相关设施" /></Section>);
  if (has("space-launch")) sections.push(
    <Section key="sl" title="航天发射场"><Item swatch={<Dot c="#00d0ff" stroke="#aef0ff" />} label="主要发射场" /></Section>);
  if (has("space-satellites")) sections.push(
    <Section key="sat" title="在轨航天器">
      <Item swatch={<Dot c="#ff5060" />} label="空间站" />
      <Item swatch={<Dot c="#ffd040" />} label="GNSS 导航" />
      <Item swatch={<Dot c="#a0e060" />} label="星链" />
      <Item swatch={<Dot c="#48d0ff" />} label="气象卫星" />
      <Item swatch={<Bar c="#7fdfff" dash />} label="轨道地面轨迹" />
    </Section>);

  if (has("weather-wind")) sections.push(
    <Section key="w" title="风速（本视野当前范围）"><Grad stops={WIND_STOPS} labels={liveRange(weatherRanges, "wind_speed", " km/h")} /></Section>);
  if (has("weather-temperature")) sections.push(
    <Section key="t" title="温度（本视野当前范围）"><Grad stops={TEMP_STOPS} labels={liveRange(weatherRanges, "temperature", "°C")} /></Section>);
  if (has("weather-precipitation")) sections.push(
    <Section key="p" title="降水（本视野当前范围）"><Grad stops={PRECIP_STOPS} labels={liveRange(weatherRanges, "precipitation", " mm")} /></Section>);
  if (has("weather-clouds")) sections.push(<Section key="c" title="云量"><Grad stops={CLOUD_STOPS} labels={["晴", "100%"]} /></Section>);
  if (has("weather-pressure")) sections.push(
    <Section key="pr" title="气压（本视野当前范围）"><Grad stops={PRECIP_STOPS} labels={liveRange(weatherRanges, "pressure", " hPa")} /></Section>);
  if (has("osint-radar")) sections.push(<Section key="r" title="降水雷达"><Grad stops={PRECIP_STOPS} labels={["小雨", "暴雨"]} /></Section>);

  if (has("weather-cyclones")) sections.push(
    <Section key="cyc" title="台风/飓风强度">
      <Item swatch={<Dot c="#5ebaff" />} label="热带低压 TD" />
      <Item swatch={<Dot c="#00e0d0" />} label="热带风暴 TS" />
      <Item swatch={<Dot c="#ffe775" />} label="1–2 级" />
      <Item swatch={<Dot c="#ff8f20" />} label="3 级" />
      <Item swatch={<Dot c="#ff3060" />} label="4–5 级" />
      <Item swatch={<Bar c="#ffffff" dash />} label="预报锥" />
    </Section>);

  if (has("osint-quakes")) sections.push(
    <Section key="q" title="地震震级"><Grad stops={QUAKE_STOPS} labels={["M2.5", "M7+"]} /></Section>);
  if (has("osint-volcanoes")) sections.push(
    <Section key="v" title="火山"><Item swatch={<Dot c="#e0533a" stroke="#ffc24d" />} label="全新世火山" /></Section>);

  if (has("osint-population")) sections.push(
    <Section key="pop" title="人口密度（人/km²，NASA SEDAC 分级色阶）"><Grad stops={["#2040ff", "#20c0c0", "#80e040", "#ffd000", "#ff2000"]} labels={["低", "高"]} /></Section>);
  if (has("energy-wind") || has("energy-solar") || has("energy-thermal")) sections.push(
    <Section key="en" title="能源设施">
      {has("energy-wind") && <Item swatch={<Dot c="#6cc0ff" />} label="风电" />}
      {has("energy-solar") && <Item swatch={<Dot c="#ffd040" />} label="光伏" />}
      {has("energy-thermal") && <Item swatch={<Dot c="#d08050" />} label="火电" />}
    </Section>);
  if (has("research-polar") || has("research-radio") || has("research-observatory")) sections.push(
    <Section key="re" title="科研设施">
      {has("research-polar") && <Item swatch={<Dot c="#80e0ff" />} label="极地科考站" />}
      {has("research-radio") && <Item swatch={<Dot c="#b080ff" />} label="射电望远镜" />}
      {has("research-observatory") && <Item swatch={<Dot c="#ffa0e0" />} label="光学天文台" />}
    </Section>);
  if (has("strategic-oil") || has("strategic-offshore") || has("strategic-special")) sections.push(
    <Section key="str2" title="战略设施">
      {has("strategic-oil") && <Item swatch={<Dot c="#c0a060" />} label="油田" />}
      {has("strategic-offshore") && <Item swatch={<Dot c="#60c0a0" />} label="海上平台" />}
      {has("strategic-special") && <Item swatch={<Dot c="#ff80a0" />} label="地下/特殊设施" />}
    </Section>);

  if (has("strategic-cables")) sections.push(
    <Section key="cb" title="海底光缆"><Item swatch={<Bar c="#4ad0e6" />} label="海缆路由" /></Section>);
  if (has("strategic-datacenters")) sections.push(
    <Section key="dc" title="数据中心">
      <Item swatch={<Dot c="#ff9900" />} label="AWS" />
      <Item swatch={<Dot c="#0089d6" />} label="Azure" />
      <Item swatch={<Dot c="#34a853" />} label="GCP" />
      <Item swatch={<Dot c="#ff6a00" />} label="阿里/腾讯/华为" />
    </Section>);
  if (has("strategic-nuclear")) sections.push(
    <Section key="nu" title="核电站">
      <Item swatch={<Dot c="#ffe600" />} label="圆圈大小 = 装机容量" />
      <Item swatch={<span style={{ width: 6, height: 6, borderRadius: "50%", border: "1px solid #ffe600", display: "inline-block" }} />} label="小圈 ≈ 1 000 MW" />
      <Item swatch={<span style={{ width: 11, height: 11, borderRadius: "50%", border: "1px solid #ffe600", display: "inline-block" }} />} label="大圈 ≈ 8 000 MW" />
    </Section>);

  if (has("routes-air")) sections.push(<Section key="ra" title="航空航线"><Item swatch={<Bar c="#46a8e0" />} label="OpenFlights" /></Section>);
  if (has("routes-sea")) sections.push(<Section key="rs" title="海运航线"><Item swatch={<Bar c="#44ddaa" />} label="主要走廊" /></Section>);

  if (has("env-terminator")) sections.push(
    <Section key="tm" title="晨昏"><Item swatch={<span style={{ width: 11, height: 8, background: "#000022", opacity: 0.5, display: "inline-block" }} />} label="夜区" /><Item swatch={<Bar c="#ffd060" dash />} label="晨昏线" /></Section>);

  if (has("grid-geo") || has("grid-utm") || has("grid-mgrs")) sections.push(
    <Section key="g" title="坐标网格">
      {has("grid-geo") && <Item swatch={<Bar c="#4a6580" />} label="经纬网" />}
      {has("grid-utm") && <Item swatch={<Bar c="#cc9933" />} label="UTM/MGRS 分区" />}
      {has("grid-mgrs") && <Item swatch={<Bar c="#6f9a72" dash />} label="MGRS 方格" />}
    </Section>);

  if (sections.length === 0) return null;

  return (
    <div style={{
      position: "absolute", bottom: 28, left: 52, zIndex: 15,
      background: "var(--bg-1)", color: "var(--text-1)",
      border: "1px solid var(--border)", backdropFilter: "blur(12px)",
      fontFamily: "var(--font-body)", minWidth: 150, maxWidth: 190,
      boxShadow: "var(--shadow-sm)",
    }}>
      <div
        onClick={() => setCollapsed((c) => !c)}
        style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "5px 9px", cursor: "pointer", borderBottom: collapsed ? "none" : "1px solid var(--border)",
        }}
      >
        <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--text-2)" }}>图例</span>
        <svg width="9" height="9" viewBox="0 0 10 10" fill="none" stroke="var(--text-dim)" strokeWidth="1.4"
          style={{ transform: collapsed ? "rotate(180deg)" : "none" }}><path d="M2,3.5 L5,6.5 L8,3.5" /></svg>
      </div>
      {!collapsed && (
        <div style={{ padding: "8px 9px", maxHeight: "calc(100vh - 220px)", overflowY: "auto" }}>
          {sections}
        </div>
      )}
    </div>
  );
}
