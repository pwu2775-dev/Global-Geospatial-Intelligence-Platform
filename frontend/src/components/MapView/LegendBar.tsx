/** 图例栏 — 按激活图层动态显示（中文，无 Emoji）。 */

import { AGE_COLORS, AGE_LABELS } from "../../utils/lightning";
import { HAF_STOPS } from "./SpaceWeatherImpactLayer";
import { useState } from "react";
import { useMapStore } from "../../store/mapStore";
import {
  WIND_RAMP, OCEAN_RAMP, WAVE_RAMP, WIND_MAX_KMH, OCEAN_MAX_KMH, WAVE_MAX_M, rampStops,
} from "../../utils/flowScales";
import {
  FLIGHT_CATEGORY_COLORS, FLIGHT_CATEGORY_ZH, HAZARD_COLORS, HAZARD_ZH,
} from "../../utils/aviationWeather";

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

// 风/海流/海浪的图例色阶与画布共用 utils/flowScales（之前图例是另一套颜色，和粒子对不上）
const WIND_STOPS = rampStops(WIND_RAMP);
const OCEAN_STOPS = rampStops(OCEAN_RAMP);
const WAVE_STOPS = rampStops(WAVE_RAMP);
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
const Ring = ({ c }: { c: string }) =>
  <span style={{ width: 10, height: 10, borderRadius: "50%", background: `${c}1f`, border: `1.5px solid ${c}`, display: "inline-block" }} />;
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

  if (has("aircraft") || has("aircraft-local")) sections.push(
    <Section key="ac" title="航班高度">
      <Item swatch={<Plane c="#48a8d8" />} label="> 10 000 m" />
      <Item swatch={<Plane c="#38b888" />} label="5–10 000 m" />
      <Item swatch={<Plane c="#d8a840" />} label="2–5 000 m" />
      <Item swatch={<Plane c="#d87030" />} label="< 2 000 m" />
      <Item swatch={<Plane c="#d05030" />} label="地面" />
    </Section>);

  if (has("ships") || has("ships-local")) sections.push(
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
  if (has("space-launch-events")) sections.push(
    <Section key="sle" title="近期发射计划"><Item swatch={<Dot c="#ff9500" stroke="#ffd9a0" />} label="计划发射事件（Launch Library 2）" /></Section>);
  if (has("space-satellites")) sections.push(
    <Section key="sat" title="在轨航天器">
      <Item swatch={<Dot c="#ff5060" />} label="空间站" />
      <Item swatch={<Dot c="#ffd040" />} label="GNSS 导航" />
      <Item swatch={<Dot c="#a0e060" />} label="星链" />
      <Item swatch={<Dot c="#48d0ff" />} label="气象卫星" />
      <Item swatch={<Bar c="#7fdfff" dash />} label="轨道地面轨迹" />
    </Section>);

  if (has("weather-wind")) sections.push(
    <Section key="w" title="风速（固定色阶，粒子越快越亮越粗）"><Grad stops={WIND_STOPS} labels={["静风", `${WIND_MAX_KMH}+ km/h`]} /></Section>);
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

  // 航空气象：色表与图层组件共用 utils/aviationWeather，避免地图和图例两套口径。
  // 缺失类别的站不绘制，所以图例只有四档，没有"未知"档。
  if (has("weather-aviation-metar")) sections.push(
    <Section key="awx" title="机场实测飞行类别（METAR）">
      <Item swatch={<Dot c={FLIGHT_CATEGORY_COLORS.VFR} />} label={`VFR ${FLIGHT_CATEGORY_ZH.VFR}`} />
      <Item swatch={<Dot c={FLIGHT_CATEGORY_COLORS.MVFR} />} label={`MVFR ${FLIGHT_CATEGORY_ZH.MVFR}`} />
      <Item swatch={<Dot c={FLIGHT_CATEGORY_COLORS.IFR} />} label={`IFR ${FLIGHT_CATEGORY_ZH.IFR}`} />
      <Item swatch={<Dot c={FLIGHT_CATEGORY_COLORS.LIFR} />} label={`LIFR ${FLIGHT_CATEGORY_ZH.LIFR}`} />
    </Section>);

  if (has("weather-aviation-sigmet")) sections.push(
    <Section key="sig" title="SIGMET 危险区">
      <Item swatch={<Dot c={HAZARD_COLORS.VA} />} label={`${HAZARD_ZH.VA} VA`} />
      <Item swatch={<Dot c={HAZARD_COLORS.TS} />} label={`${HAZARD_ZH.TS} TS`} />
      <Item swatch={<Dot c={HAZARD_COLORS.TURB} />} label={`${HAZARD_ZH.TURB} TURB`} />
      <Item swatch={<Dot c={HAZARD_COLORS.ICE} />} label={`${HAZARD_ZH.ICE} ICE`} />
      <Item swatch={<Dot c={HAZARD_COLORS.TC} />} label={`${HAZARD_ZH.TC} TC`} />
    </Section>);

  // 海浪 / 海流：固定色阶，与 WaveCanvas / OceanCurrentCanvas 共用 utils/flowScales
  if (has("weather-waves")) sections.push(
    <Section key="wv" title="海浪（粒子颜色=浪高）">
      <Grad stops={WAVE_STOPS} labels={["0 m", `${WAVE_MAX_M}+ m`]} />
    </Section>);
  if (has("weather-ocean-current")) sections.push(
    <Section key="oc" title="海流（粒子颜色=流速）">
      <Grad stops={OCEAN_STOPS} labels={["静水", `${+(OCEAN_MAX_KMH / 3.6).toFixed(1)}+ m/s`]} />
    </Section>);
  // NASA FIRMS 火点：颜色与半径随亮温(K)变化，取自 FirmsLayer
  if (has("osint-firms")) sections.push(
    <Section key="fr" title="活动火点（NASA FIRMS）">
      <Grad stops={["#ff8c3a", "#ff4d1a", "#ffd23a"]} labels={["亮温 300 K", "400 K"]} />
      <div style={{ fontSize: 8, color: "var(--text-3)", marginTop: 2 }}>点越大 = 亮温越高 · VIIRS 近实时</div>
    </Section>);

  if (has("osint-quakes")) sections.push(
    <Section key="q" title="地震震级"><Grad stops={QUAKE_STOPS} labels={["M2.5", "M7+"]} /></Section>);
  if (has("osint-volcanoes")) sections.push(
    <Section key="v" title="火山"><Item swatch={<Dot c="#e0533a" stroke="#ffc24d" />} label="全新世火山" /></Section>);

  if (has("osint-population")) sections.push(
    <Section key="pop" title="人口密度（人/km²，NASA SEDAC 分级色阶）"><Grad stops={["#2040ff", "#20c0c0", "#80e040", "#ffd000", "#ff2000"]} labels={["低", "高"]} /></Section>);
  // 电网：线路电压配色与 OpenInfraMap voltage_scale 一致，电厂燃料配色取自 PowerGridLayer
  if (has("energy-grid-lines") || has("energy-grid-substations")) sections.push(
    <Section key="gv" title="输电网电压（kV）">
      <Item swatch={<Bar c="#7A7A85" />} label="< 10 / 未知" />
      <Item swatch={<Bar c="#6E97B8" />} label="10 – 25" />
      <Item swatch={<Bar c="#55B555" />} label="25 – 52" />
      <Item swatch={<Bar c="#B59F10" />} label="52 – 132" />
      <Item swatch={<Bar c="#B55D00" />} label="132 – 220" />
      <Item swatch={<Bar c="#C73030" />} label="220 – 310" />
      <Item swatch={<Bar c="#B54EB2" />} label="310 – 550" />
      <Item swatch={<Bar c="#00C1CF" />} label="> 550" />
    </Section>);
  if (has("energy-grid-plants")) sections.push(
    <Section key="gf" title="电厂燃料">
      <Item swatch={<Dot c="#5b5b66" />} label="煤" />
      <Item swatch={<Dot c="#c8862e" />} label="天然气 / 石油" />
      <Item swatch={<Dot c="#d23b3b" />} label="核能" />
      <Item swatch={<Dot c="#3a86c8" />} label="水电" />
      <Item swatch={<Dot c="#e6b422" />} label="太阳能" />
      <Item swatch={<Dot c="#4fb46a" />} label="风电" />
      <Item swatch={<Dot c="#7a9a3a" />} label="生物质" />
      <Item swatch={<Dot c="#c8602e" />} label="地热" />
      <Item swatch={<Dot c="#9a6ec8" />} label="储能" />
      <Item swatch={<Dot c="#8a909a" />} label="其他 / 未知" />
    </Section>);
  if (has("energy-live-power")) sections.push(
    <Section key="lp" title="实时电力">
      <Item swatch={<Dot c="#3ddc84" stroke="#e8fff3" />} label="美国 EIA 平衡区 / 英国全国（点击看负荷与发电构成）" />
    </Section>);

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

  if (has("env-subsolar")) sections.push(
    <Section key="sun" title="太阳直射点">
      <Item swatch={<Dot c="#fff3b0" stroke="#ff9d00" />} label="此刻太阳位于天顶（点击查看赤纬/回归线距离）" />
      <Item swatch={<Bar c="#ffcf5a" dash />} label="未来 24 小时日下点轨迹（每小时西移约 15°）" />
    </Section>);

  if (has("env-terminator")) sections.push(
    <Section key="tm" title="晨昏"><Item swatch={<span style={{ width: 11, height: 8, background: "#000022", opacity: 0.5, display: "inline-block" }} />} label="夜区" /><Item swatch={<Bar c="#ffd060" dash />} label="晨昏线" /></Section>);

  if (has("grid-geo") || has("grid-utm") || has("grid-mgrs")) sections.push(
    <Section key="g" title="坐标网格">
      {has("grid-geo") && <Item swatch={<Bar c="#6f9bc2" />} label="经纬网" />}
      {has("grid-utm") && <Item swatch={<Bar c="#cc9933" />} label="UTM/MGRS 分区" />}
      {has("grid-mgrs") && <Item swatch={<Bar c="#6f9a72" dash />} label="MGRS 方格" />}
    </Section>);

  // ── 冲突与人道事件（ACLED / ReliefWeb / WHO，配色取自 HumanitarianLayers）──
  if (has("conflict-events") || has("osint-humanitarian") || has("osint-outbreaks")) sections.push(
    <Section key="hum" title="冲突与人道事件">
      {has("conflict-events") && <>
        <Item swatch={<Dot c="#e8443a" />} label="武装冲突（大小=伤亡数）" />
        <Item swatch={<Dot c="#ff8c20" />} label="爆炸/远程打击" />
        <Item swatch={<Dot c="#b02a5a" />} label="针对平民的暴力" />
        <Item swatch={<Dot c="#3f8ce8" />} label="抗议" />
        <Item swatch={<Dot c="#9a5ce0" />} label="骚乱" />
      </>}
      {has("osint-humanitarian") && <>
        <Item swatch={<Dot c="#ff5c3a" />} label="人道预警（ReliefWeb）" />
        <Item swatch={<Dot c="#f0a830" />} label="持续危机" />
      </>}
      {has("osint-outbreaks") && <Item swatch={<Dot c="#2fc4a8" stroke="#d8fff5" />} label="疾病暴发（WHO）" />}
    </Section>);

  // ── 冲突态势（战线颜色为 DeepStateMap 自带语义；冲突区为资料自带配色）──
  if (has("conflict-frontlines") || has("conflict-zones")) sections.push(
    <Section key="cz" title="冲突态势">
      {has("conflict-frontlines") && <Item swatch={<span style={{ width: 12, height: 9, background: "#e23b3b", opacity: 0.5, display: "inline-block", border: "1px solid #e23b3b" }} />} label="战线/占领区（DeepStateMap）" />}
      {has("conflict-zones") && <Item swatch={<span style={{ width: 12, height: 9, background: "#c0392b", opacity: 0.28, display: "inline-block", border: "1px solid #c0392b" }} />} label="冲突/紧张区（静态汇编）" />}
    </Section>);

  // ── 灾害范围（OSM 社区制图，配色取自 DisasterLayers）──
  if (has("osint-disaster-extents")) sections.push(
    <Section key="dis" title="灾害范围（OSM 社区制图）">
      <Item swatch={<span style={{ width: 12, height: 9, background: "rgba(255,106,58,0.25)", border: "1px solid #ff8a55", display: "inline-block" }} />} label="标注范围（非官方边界）" />
      <Item swatch={<Bar c="#ff8a55" />} label="受损路段" />
      <Item swatch={<Dot c="#ff5c3a" stroke="#ffd0c0" />} label="标注点" />
    </Section>);

  if (has("osint-sentinel2-scenes")) sections.push(
    <Section key="s2" title="Sentinel-2 场景足迹">
      <Item swatch={<span style={{ width: 12, height: 9, background: "rgba(90,174,214,0.08)", border: "1px dashed #7bc8e8", display: "inline-block" }} />} label="已检索场景覆盖范围" />
    </Section>);

  if (has("osint-cbers4a-scenes")) sections.push(
    <Section key="cbers4a" title="CBERS-4A 场景足迹">
      <Item swatch={<span style={{ width: 12, height: 9, background: "rgba(79,214,168,0.08)", border: "1px dashed #7be8c8", display: "inline-block" }} />} label="已检索场景覆盖范围" />
    </Section>);

  if (has("osint-vantor-events")) sections.push(
    <Section key="vantor" title="Vantor 灾害事件影像">
      <Item swatch={<span style={{ width: 12, height: 9, background: "rgba(255,154,60,0.1)", border: "1px solid #ff9a3c", display: "inline-block" }} />} label="事件/采集足迹范围" />
    </Section>);

  if (has("osint-mapillary")) sections.push(
    <Section key="mapillary" title="Mapillary 街景覆盖">
      <Item swatch={<Bar c="#4a9eff" />} label="街景采集序列" />
      <Item swatch={<Dot c="#4a9eff" stroke="#fff" />} label="覆盖点位；点击查看街景（CC BY-SA 4.0）" />
    </Section>);

  if (has("osint-3dmr") || has("osint-plateau") || has("osint-osm2world")) sections.push(
    <Section key="models3d" title="三维模型 / 三维瓦片">
      {has("osint-3dmr") && <Item swatch={<Dot c="#ffb23b" stroke="#fff3c4" />} label="3DMR：全球稀疏众包模型点位；点击才加载模型" />}
      {has("osint-plateau") && <Item swatch={<span style={{ width: 12, height: 9, background: "#78aee8", border: "1px solid #d4e8ff", display: "inline-block" }} />} label="PLATEAU：仅日本；LOD1 为无纹理建筑体量" />}
      {has("osint-osm2world") && <Item swatch={<span style={{ width: 12, height: 9, background: "#75c69b", border: "1px solid #d9ffe8", display: "inline-block" }} />} label="OSM2World：仅中欧（约 5.6–16.9°E、45.1–55.8°N）" />}
    </Section>);

  if (has("transit-network")) sections.push(
    <Section key="transit-network" title="全球公交/地铁网络">
      <Item swatch={<span style={{ width: 15, height: 3, background: "#3c78d8", display: "inline-block" }} />} label="线路（颜色按线路类型/实际颜色）" />
    </Section>);

  if (has("transit-vehicles")) sections.push(
    <Section key="transit-vehicles" title="全球公交/地铁网络">
      <Item swatch={<span style={{ width: 8, height: 8, borderRadius: "50%", background: "#ffb23b", border: "1px solid #fff", display: "inline-block" }} />} label="实时位置（若信源提供）" />
    </Section>);

  if (has("road-congestion")) sections.push(
    <Section key="traffic-flow" title="道路拥堵流量（TomTom）">
      <Grad stops={["#ff3b3b", "#ffb23b", "#3bd671"]} labels={["拥堵", "畅通"]} />
    </Section>);

  if (has("road-incidents")) sections.push(
    <Section key="traffic-incidents" title="交通事故/施工">
      <Item swatch={<Dot c="#88919b" />} label="未知/无延误" />
      <Item swatch={<Dot c="#ff9d3b" />} label="中等延误" />
      <Item swatch={<Dot c="#ef4b3e" />} label="严重延误" />
      <Item swatch={<Dot c="#8f1d2c" />} label="封路等" />
    </Section>);

  if (has("road-signals")) sections.push(
    <Section key="traffic-signals" title="红绿灯位置（OSM）">
      <Item swatch={<Dot c="#ffd23b" stroke="#4d3d05" />} label="仅位置，非实时相位状态" />
    </Section>);

  // ── 交通实时（配色取自 TransportLayers）──
  if (has("transport-ports") || has("transit-nl") || has("trains-fi")) sections.push(
    <Section key="tr" title="交通实时">
      {has("transport-ports") && <Item swatch={<Dot c="#40b8f0" stroke="#bfe8ff" />} label="港口（大小=在港船舶）" />}
      {has("transit-nl") && <Item swatch={<Dot c="#ffb040" stroke="#3a2408" />} label="荷兰公交车辆" />}
      {has("trains-fi") && <Item swatch={<Dot c="#48e0a0" stroke="#062a1c" />} label="芬兰列车" />}
    </Section>);

  if (has("astro-subpoints")) sections.push(
    <Section key="astro" title="天体星下点">
      <Item swatch={<Dot c="#ffd60a" stroke="#7a5c00" />} label="太阳" />
      <Item swatch={<Dot c="#e8f0ff" stroke="#3a4452" />} label="月亮" />
    </Section>);

  // ── 道路交通传感器（配色取自 RoadTmsLayer 按均速分档）──
  // 监控画面：快照 = 青色，直播 = 红橙色带浅边(取自 FeatureLayers 的 osint-cctv)
  if (has("osint-cctv")) sections.push(
    <Section key="cctv" title="监控画面">
      <Item swatch={<Dot c="#30d0c0" stroke="#0a1a1a" />} label="交通局快照（每 5 分钟刷新）" />
      <Item swatch={<Dot c="#ff5a3c" stroke="#ffcbb0" />} label="公开直播画面" />
    </Section>);

  if (has("road-tms")) sections.push(
    <Section key="rtd" title="道路交通（TMS 平均车速）">
      <Grad stops={["#ff3b30", "#ff9500", "#ffd60a", "#30d158"]} labels={["0 拥堵", "100+ 畅通"]} />
      <div style={{ fontSize: 8, color: "var(--text-3)", marginTop: 2 }}>km/h · 芬兰路网（Digitraffic）</div>
    </Section>);

  // ── 港口中断事件（按警报级别着色，取自 DisruptionsLayer）──
  if (has("transport-disruptions")) sections.push(
    <Section key="pdis" title="港口中断事件（PortWatch）">
      <Item swatch={<Dot c="#ff453a" />} label="红色警报（气旋/地震等）" />
      <Item swatch={<Dot c="#ff9500" />} label="橙色警报" />
      <Item swatch={<Dot c="#ffd60a" />} label="其他警报" />
    </Section>);

  // ── 共享单车（配色取自 BikeshareLayer）──
  if (has("transport-bikeshare")) sections.push(
    <Section key="bike" title="共享单车（CityBikes）">
      <Item swatch={<Dot c="#30d67a" stroke="#0c3a20" />} label="运营商（点击下钻站点）" />
      <Grad stops={["#ff453a", "#ffd60a", "#30d67a"]} labels={["站点空", "站点满"]} />
      <Item swatch={<Dot c="#5a6470" />} label="容量未知" />
    </Section>);

  // ── 网络情报（配色取自 OoniCountryLayer / FeatureLayers）──
  if (has("osint-ooni") || has("osint-cyber") || has("osint-outages") || has("osint-gdelt") || has("osint-telegram") || has("osint-recon") || has("osint-eonet")) sections.push(
    <Section key="net" title="网络情报">
      {has("osint-ooni") && <>
        <Grad stops={["#12382f", "#1b5a49", "#706124", "#7c472f", "#9b4435"]} labels={["异常率 0%", "≥15%"]} />
        <Item swatch={<Dot c="#26353d" />} label="无数据/样本不足" />
      </>}
      {has("osint-cyber") && <Item swatch={<Dot c="#ff3b3b" stroke="#ff9a9a" />} label="僵尸网络 C2（abuse.ch）" />}
      {has("osint-outages") && <Item swatch={<Dot c="#ff6a3a" />} label="互联网中断（IODA）" />}
      {has("osint-gdelt") && <Item swatch={<Dot c="#4ad0e6" stroke="#bdf0fa" />} label="全球新闻热点（GDELT）" />}
      {has("osint-telegram") && <Grad stops={["#4ad0e6", "#e0a020", "#e23b3b"]} labels={["风险 1", "10"]} />}
      {has("osint-eonet") && <Item swatch={<Dot c="#ff6a3a" stroke="#ffffff" />} label="自然事件（野火/风暴/火山…，按类别着色）" />}
      {has("osint-recon") && <>
        <Item swatch={<Dot c="#4dd0ff" stroke="#04121a" />} label="RECON：IP 情报 / DNS 解析（城市级）" />
        <Item swatch={<Dot c="#37e0a0" stroke="#04121a" />} label="RECON：证书主机（城市级）" />
        <Item swatch={<Ring c="#b48cff" />} label="RECON：WHOIS 注册地（国家级，空心环）" />
      </>}
    </Section>);

  // ── 空气质量（US AQI 分级，step 色阶取自 FeatureLayers）──
  if (has("osint-airquality")) sections.push(
    <Section key="aq" title="空气质量（主要城市）">
      <Grad stops={["#44ff88", "#c8f048", "#ffd040", "#ff8040", "#ff4040", "#a040c0"]} labels={["US AQI 优", "严重"]} />
    </Section>);

  // ── 基础设施：机场/港口（配色取自 AirportsLayer / PortsLayer）──
  if (has("infrastructure-airports") || has("infrastructure-ports")) sections.push(
    <Section key="ap" title="机场 / 港口">
      {has("infrastructure-airports") && <Item swatch={<Dot c="#4f9ec8" stroke="#bfe6ff" />} label="机场（按规模分级）" />}
      {has("infrastructure-ports") && <>
        <Item swatch={<Dot c="#1fd17a" stroke="#eafff2" />} label="大型港（z2 起）" />
        <Item swatch={<Dot c="#33c884" />} label="中型港（z5 起）" />
        <Item swatch={<Dot c="#4cc888" />} label="小型港（z7 起）" />
      </>}
    </Section>);

  // ── 卫星栅格叠加（GIBS 等栅格无统一点色，仅列来源不编造色阶）──
  if (has("night-lights") || has("geology-macrostrat") || has("osint-fires") || has("osint-satellite") || has("osint-ndvi") || has("osint-landcover") || has("osint-landcover-10m") || has("weather-sea-ice")) sections.push(
    <Section key="ras" title="地质与卫星叠加">
      {has("geology-macrostrat") && <Item swatch={<span style={{ width: 12, height: 9, background: "linear-gradient(90deg,#E36956,#99C08D,#812B92)", border: "1px solid var(--border-2)", display: "inline-block" }} />} label="基岩地质单元（Macrostrat 标准配色）" />}
      {has("night-lights") && <Item swatch={<span style={{ width: 12, height: 9, background: "linear-gradient(90deg,#0c0c14,#3a3a20,#ffd060)", border: "1px solid var(--border-2)", display: "inline-block" }} />} label="夜光亮度（Black Marble）" />}
      {has("osint-satellite") && <Item swatch={<span style={{ width: 12, height: 9, background: "#1a2a1a", border: "1px solid var(--border-2)", display: "inline-block" }} />} label="真彩影像（NASA GIBS）" />}
      {has("osint-fires") && <Item swatch={<span style={{ width: 12, height: 9, background: "#2a1a1a", border: "1px solid var(--border-2)", display: "inline-block" }} />} label="热异常/火点（VIIRS）" />}
      {has("osint-ndvi") && <Item swatch={<span style={{ width: 12, height: 9, background: "#1a2a10", border: "1px solid var(--border-2)", display: "inline-block" }} />} label="植被指数 NDVI" />}
      {has("osint-landcover") && <Item swatch={<span style={{ width: 12, height: 9, background: "#2a2a10", border: "1px solid var(--border-2)", display: "inline-block" }} />} label="地表覆盖分类" />}
      {has("osint-landcover-10m") && <Item swatch={<span style={{ width: 12, height: 9, background: "#102a2a", border: "1px solid var(--border-2)", display: "inline-block" }} />} label="地表覆盖 10m（Sentinel-2）" />}
      {has("weather-sea-ice") && <Item swatch={<span style={{ width: 12, height: 9, background: "#d8ecf4", border: "1px solid var(--border-2)", display: "inline-block" }} />} label="海冰浓度（AMSR2）" />}
    </Section>);

  // ── 气象告警/潮汐（配色取自 WeatherAlertsLayer / TideLayer）──
  if (has("weather-alerts")) sections.push(
    <Section key="wa" title="天气预警（美 NWS）">
      <Grad stops={["#e0c92e", "#e0902e", "#e0301e", "#b10026"]} labels={["注意", "紧急"]} />
    </Section>);
  if (has("weather-tides")) sections.push(
    <Section key="td" title="潮汐站（美国）"><Item swatch={<Dot c="#38d6e0" stroke="#06212a" />} label="NOAA 验潮站" /></Section>);

  // ── 行政区划（配色取自 BoundariesLayer）──
  if (has("grid-timezones")) sections.push(
    <Section key="tz" title="时区区划（当前 UTC 偏移）">
      <Grad stops={["#7a2ce0", "#2c6ce0", "#2ce0c8", "#e0d02c", "#e0662c", "#e02c6c"]} labels={["UTC-12", "UTC+14"]} />
      <Item swatch={<Bar c="#ffd60a" dash />} label="国际日期变更线（近似路径）" />
    </Section>);

  if (has("admin-countries") || has("admin-provinces")) sections.push(
    <Section key="adm" title="行政区划（Natural Earth）">
      {has("admin-countries") && <Item swatch={<Bar c="#c8d6e6" />} label="国界" />}
      {has("admin-provinces") && <Item swatch={<Bar c="#9fb8d0" dash />} label="省/州界" />}
    </Section>);

  if (has("admin-disputed")) sections.push(
    <Section key="disp" title="争议海域声索线（中立参考·不代表本平台立场）">
      <Item swatch={<Bar c="#e0a94a" dash />} label="九段线经典版（中国大陆/台湾当局主张·暂缺2023年台湾以东新增段）" />
    </Section>);

  if (has("terrain-rainpath")) sections.push(
    <Section key="rainpath" title="雨滴流向（DEM 推算）">
      <Item swatch={<Bar c="#4ab3ff" />} label="雨滴沿地形最陡下降方向的流路" />
      <Item swatch={<Dot c="#9fdcff" stroke="#0b5fa8" />} label="落点 / 终点（标注高程）" />
    </Section>);

  if (has("terrain-hypsometric")) sections.push(
    <Section key="hypso" title="分层设色地形（海拔）">
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 9, background: "linear-gradient(90deg,#4f8a5b,#d9cf94,#a37650,#fff)" }} />} label="低地绿 → 丘陵黄褐 → 高山灰白（配色方案与海拔范围见图层设置）" />
    </Section>);

  if (has("space-hf-absorption")) sections.push(
    <Section key="hfabs" title="短波吸收（D-RAP，受影响最高频率）">
      <Grad stops={HAF_STOPS.map(([, c]) => c)} labels={["1 MHz", "30 MHz"]} />
      <Item swatch={<Dot c="rgba(0,0,0,0)" stroke="#ff4d4f" />} label="吸收区内的 HF 接收机（≥ 5 MHz 受影响）" />
    </Section>);
  if (has("space-aurora-kp")) sections.push(
    <Section key="aurorakp" title="极光边界（按 Kp 估算）">
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 0, borderTop: "2px dashed #5dff9a" }} />} label="极光赤道向边界（地磁纬度 66° − 2°·Kp）" />
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 9, background: "rgba(192,132,252,0.3)" }} />} label="极盖吸收区（仅 SEP 事件视图）" />
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 0, borderTop: "2px dotted #f8fafc" }} />} label="等离子体层顶足点（外辐射带内缘，按前 24 小时最大 Kp）" />
    </Section>);
  if (has("weather-lightning")) sections.push(
    <Section key="lightning" title="闪电（Blitzortung，按发生时间）">
      {AGE_LABELS.map((l, i) => <Item key={l} swatch={<Dot c={AGE_COLORS[i]} stroke="#06212a" />} label={l} />)}
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 9, border: "1px dashed #8a99a8" }} />} label="志愿者网，覆盖不均：相对活跃度，不是绝对闪电数" />
    </Section>);

  if (has("weather-geosat")) sections.push(
    <Section key="geosat" title="静止卫星云图（NASA GIBS）">
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 9, background: "linear-gradient(90deg,#1a2a3a,#8fb4d8,#fff)" }} />} label="真彩/可见光：云越亮越厚（可见光仅日间）" />
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 9, background: "linear-gradient(90deg,#000,#777,#fff)" }} />} label="干净红外：越白云顶越冷（越高）" />
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 9, background: "linear-gradient(90deg,#2a8a3a,#3a5acf,#c04040)" }} />} label="空气质量合成 RGB：气团类型" />
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 9, border: "1px dashed #8a99a8" }} />} label="约 1 小时延迟，非实时；仅卫星视场内有图" />
    </Section>);

  if (has("osint-taiwan-adiz")) sections.push(
    <Section key="adiz" title="台海周边军事活动（国防部示意图）">
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 9, background: "rgba(224,54,44,0.4)", border: "1px solid #e0362c" }} />} label="解放军活动区域" />
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 0, borderTop: "2px dashed #a3241d" }} />} label="气球轨迹" />
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 9, background: "rgba(246,201,122,0.3)" }} />} label="实际防空识别区" />
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 0, borderTop: "2px solid #3aa0ff" }} />} label="防空识别区边界（虚线为另一侧）" />
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 0, borderTop: "2px dashed #f2a33a" }} />} label="海峡中线" />
    </Section>);

  if (has("user-pins")) sections.push(
    <Section key="pins" title="标注">
      <Item swatch={<Dot c="#ffd24d" stroke="#3a2a06" />} label="我的图钉（右键菜单添加，仅存于本机浏览器）" />
    </Section>);

  if (has("osint-air-accidents") || has("osint-marine-casualties")) sections.push(
    <Section key="accidents" title="事故记录（Wikidata 知名事故·非完整）">
      {has("osint-air-accidents") && <Item swatch={<Dot c="#ff8a5c" stroke="#ffd2bf" />} label="航空事故" />}
      {has("osint-marine-casualties") && <Item swatch={<Dot c="#4fc3d9" stroke="#bdeef7" />} label="海难" />}
      <Item swatch={<Dot c="#888" />} label="圆点越大遇难人数越多；未记载人数的最小" />
    </Section>);

  if (has("admin-eez")) sections.push(
    <Section key="eez" title="海上边界（专属经济区·Marine Regions/VLIZ）">
      <Item swatch={<Bar c="#4a8f8f" />} label="12 海里领海线" />
      <Item swatch={<Bar c="#1f3d3d" />} label="200 海里专属经济区外缘" />
      <Item swatch={<Bar c="#2f6b3a" />} label="中间线（等距线）" />
      <Item swatch={<Bar c="#3a4ad0" />} label="条约划定边界" />
      <Item swatch={<Bar c="#e0584a" dash />} label="未划定 / 争议（虚线）" />
      <Item swatch={<Bar c="#9a9a9a" dash />} label="基线（群岛 / 正常 / 直线）" />
    </Section>);

  if (has("admin-tianditu-boundary")) sections.push(
    <Section key="tdt" title="官方边界注记（天地图·国家基础地理信息中心现行口径）">
      <Item swatch={<Bar c="#8ec6ff" />} label="含最新南海诸线与陆地边界标注" />
    </Section>);

  if (sections.length === 0) return null;

  return (
    <div className="ggip-legend" style={{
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
