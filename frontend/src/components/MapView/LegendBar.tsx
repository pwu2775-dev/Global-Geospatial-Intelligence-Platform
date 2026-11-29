/** 图例栏 — 按激活图层动态显示。文案在 i18n/catalogs/legend.ts，渲染期查表。 */

import { AGE_COLORS } from "../../utils/lightning";
import { HAF_STOPS } from "./SpaceWeatherImpactLayer";
import { useState } from "react";
import { useMapStore } from "../../store/mapStore";
import {
  WIND_RAMP, OCEAN_RAMP, WAVE_RAMP, WIND_MAX_KMH, OCEAN_MAX_KMH, WAVE_MAX_M, rampStops,
} from "../../utils/flowScales";
import {
  FLIGHT_CATEGORY_COLORS, HAZARD_COLORS,
} from "../../utils/aviationWeather";
import { useCatalog } from "../../i18n/catalog";
import { LEGEND } from "../../i18n/catalogs/legend";
import { formatDecimal, formatNumber, useLanguage } from "../../i18n";

// 配置了该密钥时，温度/降水/云量/气压改用 OpenWeatherMap 官方栅格瓦片
// （temp_new/precipitation_new/...），不再走后端 /weather/grid 的按视口
// 归一化色阶——那套动态范围此时根本不适用，图例不能显示它。
// OWM 官方色阶未经我们验证，不在这里编造具体数值，只诚实标注来源。
const OWM_KEY = ((import.meta as any).env?.VITE_OPENWEATHER_API_KEY ?? "").trim();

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
const FLIGHT_CATS = ["VFR", "MVFR", "IFR", "LIFR"] as const;
const SIGMET_CODES = ["VA", "TS", "TURB", "ICE", "TC"] as const;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 8, minWidth: 0 }}>
      <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.06em", color: "var(--text-2)", marginBottom: 3, minWidth: 0, overflowWrap: "break-word" }}>{title}</div>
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
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 4, fontSize: 8, color: "var(--text-3)", minWidth: 0 }}>
        <span style={{ minWidth: 0, overflowWrap: "break-word" }}>{labels[0]}</span>
        <span style={{ minWidth: 0, overflowWrap: "break-word" }}>{labels[1]}</span>
      </div>
    </>
  );
}
function Item({ swatch, label }: { swatch: React.ReactNode; label: string }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", flexWrap: "wrap", gap: 6, fontSize: 10, color: "var(--text-2)", padding: "1px 0", minWidth: 0 }}>
      <span style={{ width: 12, display: "inline-flex", justifyContent: "center", flexShrink: 0 }}>{swatch}</span>
      <span style={{ minWidth: 0, flex: "1 1 0", overflowWrap: "break-word" }}>{label}</span>
    </div>
  );
}
function Note({ text }: { text: string }) {
  return <div style={{ fontSize: 8, color: "var(--text-3)", marginTop: 2, minWidth: 0, overflowWrap: "break-word" }}>{text}</div>;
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
  const language = useLanguage();
  const ids = useMapStore((s) => s.activeLayerIds);
  const weatherRanges = useMapStore((s) => s.weatherRanges);
  const [collapsed, setCollapsed] = useState(false);
  const t = useCatalog(LEGEND, "legend");
  const has = (id: string) => ids.has(id);

  /**
   * 天气热力图（温度/降水/云量/气压）的色阶范围由后端按当前视口数据动态
   * 归一化，不是固定量纲。图例必须读实时范围。
   */
  const range = (key: string, unit: string, digits = 0): [string, string] => {
    if (OWM_KEY && key !== "wind_speed") return [t("owmName"), t("owmScale")];
    const row = weatherRanges?.[key];
    if (!row) return ["—", t("loading")];
    const [lo, hi] = row;
    return [`${formatDecimal(lo, language, digits)}${unit}`, `${formatDecimal(hi, language, digits)}${unit}`];
  };

  const sections: React.ReactNode[] = [];

  if (has("aircraft") || has("aircraft-local")) sections.push(
    <Section key="ac" title={t("ac.title")}>
      <Item swatch={<Plane c="#48a8d8" />} label={t("ac.h1")} />
      <Item swatch={<Plane c="#38b888" />} label={t("ac.h2")} />
      <Item swatch={<Plane c="#d8a840" />} label={t("ac.h3")} />
      <Item swatch={<Plane c="#d87030" />} label={t("ac.h4")} />
      <Item swatch={<Plane c="#d05030" />} label={t("ac.gnd")} />
    </Section>);

  if (has("ships") || has("ships-local")) sections.push(
    <Section key="sh" title={t("sh.title")}>
      <Item swatch={<Dot c="#48a8d8" />} label={t("sh.cargo")} />
      <Item swatch={<Dot c="#d87030" />} label={t("sh.tanker")} />
      <Item swatch={<Dot c="#38c878" />} label={t("sh.pax")} />
      <Item swatch={<Dot c="#c0c040" />} label={t("sh.fish")} />
      <Item swatch={<Dot c="#d04848" />} label={t("sh.mil")} />
    </Section>);

  if (has("mil-aircraft")) sections.push(
    <Section key="ma" title={t("ma.title")}><Item swatch={<span style={{ color: "#ffb020", fontSize: 12 }}>▲</span>} label={t("ma.item")} /></Section>);
  if (has("mil-bases")) sections.push(
    <Section key="mb" title={t("mb.title")}><Item swatch={<Dot c="#d04030" stroke="#ff7a5a" />} label={t("mb.item")} /></Section>);
  if (has("mil-nuclear")) sections.push(
    <Section key="mn" title={t("mn.title")}><Item swatch={<Dot c="#c060ff" stroke="#e0b0ff" />} label={t("mn.item")} /></Section>);
  if (has("space-launch")) sections.push(
    <Section key="sl" title={t("sl.title")}><Item swatch={<Dot c="#00d0ff" stroke="#aef0ff" />} label={t("sl.item")} /></Section>);
  if (has("space-launch-events")) sections.push(
    <Section key="sle" title={t("sle.title")}><Item swatch={<Dot c="#ff9500" stroke="#ffd9a0" />} label={t("sle.item")} /></Section>);
  if (has("space-satellites")) sections.push(
    <Section key="sat" title={t("sat.title")}>
      <Item swatch={<Dot c="#ff5060" />} label={t("sat.station")} />
      <Item swatch={<Dot c="#ffd040" />} label={t("sat.gnss")} />
      <Item swatch={<Dot c="#a0e060" />} label={t("sat.starlink")} />
      <Item swatch={<Dot c="#48d0ff" />} label={t("sat.wx")} />
      <Item swatch={<Bar c="#7fdfff" dash />} label={t("sat.track")} />
    </Section>);

  if (has("weather-wind")) sections.push(
    <Section key="w" title={t("wind.title")}><Grad stops={WIND_STOPS} labels={[t("wind.calm"), t("wind.hi", { n: formatNumber(WIND_MAX_KMH, language) })]} /></Section>);
  if (has("weather-temperature")) sections.push(
    <Section key="temp" title={t("temp.title")}><Grad stops={TEMP_STOPS} labels={range("temperature", "°C")} /></Section>);
  if (has("weather-precipitation")) sections.push(
    <Section key="p" title={t("precip.title")}><Grad stops={PRECIP_STOPS} labels={range("precipitation", " mm")} /></Section>);
  if (has("weather-clouds")) sections.push(<Section key="c" title={t("cloud.title")}><Grad stops={CLOUD_STOPS} labels={[t("cloud.clear"), t("cloud.full")]} /></Section>);
  if (has("weather-pressure")) sections.push(
    <Section key="pr" title={t("press.title")}><Grad stops={PRECIP_STOPS} labels={range("pressure", " hPa")} /></Section>);
  if (has("osint-radar")) sections.push(<Section key="r" title={t("radar.title")}><Grad stops={PRECIP_STOPS} labels={[t("radar.light"), t("radar.heavy")]} /></Section>);

  if (has("weather-cyclones")) sections.push(
    <Section key="cyc" title={t("cyc.title")}>
      <Item swatch={<Dot c="#5ebaff" />} label={t("cyc.td")} />
      <Item swatch={<Dot c="#00e0d0" />} label={t("cyc.ts")} />
      <Item swatch={<Dot c="#ffe775" />} label={t("cyc.c12")} />
      <Item swatch={<Dot c="#ff8f20" />} label={t("cyc.c3")} />
      <Item swatch={<Dot c="#ff3060" />} label={t("cyc.c45")} />
      <Item swatch={<Bar c="#ffffff" dash />} label={t("cyc.cone")} />
    </Section>);

  // 航空气象：色表与图层组件共用 utils/aviationWeather，避免地图和图例两套口径。
  // 缺失类别的站不绘制，所以图例只有四档，没有"未知"档。
  if (has("weather-aviation-metar")) sections.push(
    <Section key="awx" title={t("metar.title")}>
      {FLIGHT_CATS.map((k) => <Item key={k} swatch={<Dot c={FLIGHT_CATEGORY_COLORS[k]} />} label={t(`metar.${k}`)} />)}
    </Section>);

  if (has("weather-aviation-sigmet")) sections.push(
    <Section key="sig" title={t("sig.title")}>
      {SIGMET_CODES.map((k) => <Item key={k} swatch={<Dot c={HAZARD_COLORS[k]} />} label={t(`sig.${k}`)} />)}
    </Section>);

  // 海浪 / 海流：固定色阶，与 WaveCanvas / OceanCurrentCanvas 共用 utils/flowScales
  if (has("weather-waves")) sections.push(
    <Section key="wv" title={t("wave.title")}>
      <Grad stops={WAVE_STOPS} labels={[t("wave.lo"), t("wave.hi", { n: WAVE_MAX_M })]} />
    </Section>);
  if (has("weather-ocean-current")) sections.push(
    <Section key="oc" title={t("ocean.title")}>
      <Grad stops={OCEAN_STOPS} labels={[t("ocean.calm"), t("ocean.hi", { n: +(OCEAN_MAX_KMH / 3.6).toFixed(1) })]} />
    </Section>);
  // NASA FIRMS 火点：颜色与半径随亮温(K)变化，取自 FirmsLayer
  if (has("osint-firms")) sections.push(
    <Section key="fr" title={t("firms.title")}>
      <Grad stops={["#ff8c3a", "#ff4d1a", "#ffd23a"]} labels={[t("firms.lo"), t("firms.hi")]} />
      <Note text={t("firms.cap")} />
    </Section>);

  if (has("osint-quakes")) sections.push(
    <Section key="q" title={t("quake.title")}><Grad stops={QUAKE_STOPS} labels={[t("quake.lo"), t("quake.hi")]} /></Section>);
  if (has("osint-volcanoes")) sections.push(
    <Section key="v" title={t("vol.title")}><Item swatch={<Dot c="#e0533a" stroke="#ffc24d" />} label={t("vol.item")} /></Section>);

  if (has("osint-population")) sections.push(
    <Section key="pop" title={t("pop.title")}><Grad stops={["#2040ff", "#20c0c0", "#80e040", "#ffd000", "#ff2000"]} labels={[t("pop.lo"), t("pop.hi")]} /></Section>);
  // 电网：线路电压配色与 OpenInfraMap voltage_scale 一致，电厂燃料配色取自 PowerGridLayer
  if (has("energy-grid-lines") || has("energy-grid-substations")) sections.push(
    <Section key="gv" title={t("volt.title")}>
      <Item swatch={<Bar c="#7A7A85" />} label={t("volt.u")} />
      <Item swatch={<Bar c="#6E97B8" />} label={t("volt.10")} />
      <Item swatch={<Bar c="#55B555" />} label={t("volt.25")} />
      <Item swatch={<Bar c="#B59F10" />} label={t("volt.52")} />
      <Item swatch={<Bar c="#B55D00" />} label={t("volt.132")} />
      <Item swatch={<Bar c="#C73030" />} label={t("volt.220")} />
      <Item swatch={<Bar c="#B54EB2" />} label={t("volt.310")} />
      <Item swatch={<Bar c="#00C1CF" />} label={t("volt.550")} />
    </Section>);
  if (has("energy-grid-plants")) sections.push(
    <Section key="gf" title={t("fuel.title")}>
      <Item swatch={<Dot c="#5b5b66" />} label={t("fuel.coal")} />
      <Item swatch={<Dot c="#c8862e" />} label={t("fuel.gas")} />
      <Item swatch={<Dot c="#d23b3b" />} label={t("fuel.nuc")} />
      <Item swatch={<Dot c="#3a86c8" />} label={t("fuel.hydro")} />
      <Item swatch={<Dot c="#e6b422" />} label={t("fuel.solar")} />
      <Item swatch={<Dot c="#4fb46a" />} label={t("fuel.wind")} />
      <Item swatch={<Dot c="#7a9a3a" />} label={t("fuel.bio")} />
      <Item swatch={<Dot c="#c8602e" />} label={t("fuel.geo")} />
      <Item swatch={<Dot c="#9a6ec8" />} label={t("fuel.store")} />
      <Item swatch={<Dot c="#8a909a" />} label={t("fuel.other")} />
    </Section>);
  if (has("energy-live-power")) sections.push(
    <Section key="lp" title={t("live.title")}>
      <Item swatch={<Dot c="#3ddc84" stroke="#e8fff3" />} label={t("live.item")} />
    </Section>);

  if (has("energy-wind") || has("energy-solar") || has("energy-thermal")) sections.push(
    <Section key="en" title={t("en.title")}>
      {has("energy-wind") && <Item swatch={<Dot c="#6cc0ff" />} label={t("en.wind")} />}
      {has("energy-solar") && <Item swatch={<Dot c="#ffd040" />} label={t("en.solar")} />}
      {has("energy-thermal") && <Item swatch={<Dot c="#d08050" />} label={t("en.thermal")} />}
    </Section>);
  if (has("research-polar") || has("research-radio") || has("research-observatory")) sections.push(
    <Section key="re" title={t("re.title")}>
      {has("research-polar") && <Item swatch={<Dot c="#80e0ff" />} label={t("re.polar")} />}
      {has("research-radio") && <Item swatch={<Dot c="#b080ff" />} label={t("re.radio")} />}
      {has("research-observatory") && <Item swatch={<Dot c="#ffa0e0" />} label={t("re.obs")} />}
    </Section>);
  if (has("strategic-oil") || has("strategic-offshore") || has("strategic-special")) sections.push(
    <Section key="str2" title={t("str.title")}>
      {has("strategic-oil") && <Item swatch={<Dot c="#c0a060" />} label={t("str.oil")} />}
      {has("strategic-offshore") && <Item swatch={<Dot c="#60c0a0" />} label={t("str.off")} />}
      {has("strategic-special") && <Item swatch={<Dot c="#ff80a0" />} label={t("str.special")} />}
    </Section>);

  if (has("strategic-cables")) sections.push(
    <Section key="cb" title={t("cb.title")}><Item swatch={<Bar c="#4ad0e6" />} label={t("cb.item")} /></Section>);
  if (has("strategic-datacenters")) sections.push(
    <Section key="dc" title={t("dc.title")}>
      <Item swatch={<Dot c="#ff9900" />} label={t("dc.aws")} />
      <Item swatch={<Dot c="#0089d6" />} label={t("dc.azure")} />
      <Item swatch={<Dot c="#34a853" />} label={t("dc.gcp")} />
      <Item swatch={<Dot c="#ff6a00" />} label={t("dc.cn")} />
    </Section>);
  if (has("strategic-nuclear")) sections.push(
    <Section key="nu" title={t("nu.title")}>
      <Item swatch={<Dot c="#ffe600" />} label={t("nu.size")} />
      <Item swatch={<span style={{ width: 6, height: 6, borderRadius: "50%", border: "1px solid #ffe600", display: "inline-block" }} />} label={t("nu.small")} />
      <Item swatch={<span style={{ width: 11, height: 11, borderRadius: "50%", border: "1px solid #ffe600", display: "inline-block" }} />} label={t("nu.large")} />
    </Section>);

  if (has("routes-air")) sections.push(<Section key="ra" title={t("ra.title")}><Item swatch={<Bar c="#46a8e0" />} label={t("ra.item")} /></Section>);
  if (has("routes-sea")) sections.push(<Section key="rs" title={t("rs.title")}><Item swatch={<Bar c="#44ddaa" />} label={t("rs.item")} /></Section>);

  if (has("env-subsolar")) sections.push(
    <Section key="sun" title={t("sun.title")}>
      <Item swatch={<Dot c="#fff3b0" stroke="#ff9d00" />} label={t("sun.now")} />
      <Item swatch={<Bar c="#ffcf5a" dash />} label={t("sun.track")} />
    </Section>);

  if (has("env-terminator")) sections.push(
    <Section key="tm" title={t("tm.title")}><Item swatch={<span style={{ width: 11, height: 8, background: "#000022", opacity: 0.5, display: "inline-block" }} />} label={t("tm.night")} /><Item swatch={<Bar c="#ffd060" dash />} label={t("tm.line")} /></Section>);

  if (has("grid-geo") || has("grid-utm") || has("grid-mgrs")) sections.push(
    <Section key="g" title={t("grid.title")}>
      {has("grid-geo") && <Item swatch={<Bar c="#6f9bc2" />} label={t("grid.geo")} />}
      {has("grid-utm") && <Item swatch={<Bar c="#cc9933" />} label={t("grid.utm")} />}
      {has("grid-mgrs") && <Item swatch={<Bar c="#6f9a72" dash />} label={t("grid.mgrs")} />}
    </Section>);

  // ── 冲突与人道事件（ACLED / ReliefWeb / WHO，配色取自 HumanitarianLayers）──
  if (has("conflict-events") || has("osint-humanitarian") || has("osint-outbreaks")) sections.push(
    <Section key="hum" title={t("hum.title")}>
      {has("conflict-events") && <>
        <Item swatch={<Dot c="#e8443a" />} label={t("hum.armed")} />
        <Item swatch={<Dot c="#ff8c20" />} label={t("hum.expl")} />
        <Item swatch={<Dot c="#b02a5a" />} label={t("hum.civ")} />
        <Item swatch={<Dot c="#3f8ce8" />} label={t("hum.protest")} />
        <Item swatch={<Dot c="#9a5ce0" />} label={t("hum.riot")} />
      </>}
      {has("osint-humanitarian") && <>
        <Item swatch={<Dot c="#ff5c3a" />} label={t("hum.alert")} />
        <Item swatch={<Dot c="#f0a830" />} label={t("hum.crisis")} />
      </>}
      {has("osint-outbreaks") && <Item swatch={<Dot c="#2fc4a8" stroke="#d8fff5" />} label={t("hum.who")} />}
    </Section>);

  // ── 冲突态势（战线颜色为 DeepStateMap 自带语义；冲突区为资料自带配色）──
  if (has("conflict-frontlines") || has("conflict-zones")) sections.push(
    <Section key="cz" title={t("cz.title")}>
      {has("conflict-frontlines") && <Item swatch={<span style={{ width: 12, height: 9, background: "#e23b3b", opacity: 0.5, display: "inline-block", border: "1px solid #e23b3b" }} />} label={t("cz.front")} />}
      {has("conflict-zones") && <Item swatch={<span style={{ width: 12, height: 9, background: "#c0392b", opacity: 0.28, display: "inline-block", border: "1px solid #c0392b" }} />} label={t("cz.zone")} />}
    </Section>);

  // ── 灾害范围（OSM 社区制图，配色取自 DisasterLayers）──
  if (has("osint-disaster-extents")) sections.push(
    <Section key="dis" title={t("dis.title")}>
      <Item swatch={<span style={{ width: 12, height: 9, background: "rgba(255,106,58,0.25)", border: "1px solid #ff8a55", display: "inline-block" }} />} label={t("dis.area")} />
      <Item swatch={<Bar c="#ff8a55" />} label={t("dis.road")} />
      <Item swatch={<Dot c="#ff5c3a" stroke="#ffd0c0" />} label={t("dis.pt")} />
    </Section>);

  if (has("osint-sentinel2-scenes")) sections.push(
    <Section key="s2" title={t("s2.title")}>
      <Item swatch={<span style={{ width: 12, height: 9, background: "rgba(90,174,214,0.08)", border: "1px dashed #7bc8e8", display: "inline-block" }} />} label={t("sceneFoot")} />
    </Section>);

  if (has("osint-cbers4a-scenes")) sections.push(
    <Section key="cbers4a" title={t("cbers.title")}>
      <Item swatch={<span style={{ width: 12, height: 9, background: "rgba(79,214,168,0.08)", border: "1px dashed #7be8c8", display: "inline-block" }} />} label={t("sceneFoot")} />
    </Section>);

  if (has("osint-vantor-events")) sections.push(
    <Section key="vantor" title={t("vantor.title")}>
      <Item swatch={<span style={{ width: 12, height: 9, background: "rgba(255,154,60,0.1)", border: "1px solid #ff9a3c", display: "inline-block" }} />} label={t("vantor.item")} />
    </Section>);

  if (has("osint-mapillary")) sections.push(
    <Section key="mapillary" title={t("map.title")}>
      <Item swatch={<Bar c="#4a9eff" />} label={t("map.seq")} />
      <Item swatch={<Dot c="#4a9eff" stroke="#fff" />} label={t("map.pt")} />
    </Section>);

  if (has("osint-3dmr") || has("osint-plateau") || has("osint-osm2world")) sections.push(
    <Section key="models3d" title={t("m3d.title")}>
      {has("osint-3dmr") && <Item swatch={<Dot c="#ffb23b" stroke="#fff3c4" />} label={t("m3d.3dmr")} />}
      {has("osint-plateau") && <Item swatch={<span style={{ width: 12, height: 9, background: "#78aee8", border: "1px solid #d4e8ff", display: "inline-block" }} />} label={t("m3d.plateau")} />}
      {has("osint-osm2world") && <Item swatch={<span style={{ width: 12, height: 9, background: "#75c69b", border: "1px solid #d9ffe8", display: "inline-block" }} />} label={t("m3d.osm2w")} />}
    </Section>);

  if (has("transit-network")) sections.push(
    <Section key="transit-network" title={t("transit.title")}>
      <Item swatch={<span style={{ width: 15, height: 3, background: "#3c78d8", display: "inline-block" }} />} label={t("transit.line")} />
    </Section>);

  if (has("transit-vehicles")) sections.push(
    <Section key="transit-vehicles" title={t("transit.title")}>
      <Item swatch={<span style={{ width: 8, height: 8, borderRadius: "50%", background: "#ffb23b", border: "1px solid #fff", display: "inline-block" }} />} label={t("transit.veh")} />
    </Section>);

  if (has("road-congestion")) sections.push(
    <Section key="traffic-flow" title={t("tom.title")}>
      <Grad stops={["#ff3b3b", "#ffb23b", "#3bd671"]} labels={[t("tom.jam"), t("tom.free")]} />
    </Section>);

  if (has("road-incidents")) sections.push(
    <Section key="traffic-incidents" title={t("inc.title")}>
      <Item swatch={<Dot c="#88919b" />} label={t("inc.unk")} />
      <Item swatch={<Dot c="#ff9d3b" />} label={t("inc.mid")} />
      <Item swatch={<Dot c="#ef4b3e" />} label={t("inc.bad")} />
      <Item swatch={<Dot c="#8f1d2c" />} label={t("inc.closed")} />
    </Section>);

  if (has("road-signals")) sections.push(
    <Section key="traffic-signals" title={t("sigl.title")}>
      <Item swatch={<Dot c="#ffd23b" stroke="#4d3d05" />} label={t("sigl.item")} />
    </Section>);

  // ── 交通实时（配色取自 TransportLayers）──
  if (has("transport-ports") || has("transit-nl") || has("trains-fi")) sections.push(
    <Section key="tr" title={t("tr.title")}>
      {has("transport-ports") && <Item swatch={<Dot c="#40b8f0" stroke="#bfe8ff" />} label={t("tr.port")} />}
      {has("transit-nl") && <Item swatch={<Dot c="#ffb040" stroke="#3a2408" />} label={t("tr.nl")} />}
      {has("trains-fi") && <Item swatch={<Dot c="#48e0a0" stroke="#062a1c" />} label={t("tr.fi")} />}
    </Section>);

  if (has("astro-subpoints")) sections.push(
    <Section key="astro" title={t("astro.title")}>
      <Item swatch={<Dot c="#ffd60a" stroke="#7a5c00" />} label={t("astro.sun")} />
      <Item swatch={<Dot c="#e8f0ff" stroke="#3a4452" />} label={t("astro.moon")} />
    </Section>);

  // ── 道路交通传感器（配色取自 RoadTmsLayer 按均速分档）──
  // 监控画面：快照 = 青色，直播 = 红橙色带浅边(取自 FeatureLayers 的 osint-cctv)
  if (has("osint-cctv")) sections.push(
    <Section key="cctv" title={t("cctv.title")}>
      <Item swatch={<Dot c="#30d0c0" stroke="#0a1a1a" />} label={t("cctv.snap")} />
      <Item swatch={<Dot c="#ff5a3c" stroke="#ffcbb0" />} label={t("cctv.live")} />
    </Section>);

  if (has("road-tms")) sections.push(
    <Section key="rtd" title={t("tms.title")}>
      <Grad stops={["#ff3b30", "#ff9500", "#ffd60a", "#30d158"]} labels={[t("tms.lo"), t("tms.hi")]} />
      <Note text={t("tms.cap")} />
    </Section>);

  // ── 港口中断事件（按警报级别着色，取自 DisruptionsLayer）──
  if (has("transport-disruptions")) sections.push(
    <Section key="pdis" title={t("pdis.title")}>
      <Item swatch={<Dot c="#ff453a" />} label={t("pdis.red")} />
      <Item swatch={<Dot c="#ff9500" />} label={t("pdis.orange")} />
      <Item swatch={<Dot c="#ffd60a" />} label={t("pdis.other")} />
    </Section>);

  // ── 共享单车（配色取自 BikeshareLayer）──
  if (has("transport-bikeshare")) sections.push(
    <Section key="bike" title={t("bike.title")}>
      <Item swatch={<Dot c="#30d67a" stroke="#0c3a20" />} label={t("bike.op")} />
      <Grad stops={["#ff453a", "#ffd60a", "#30d67a"]} labels={[t("bike.empty"), t("bike.full")]} />
      <Item swatch={<Dot c="#5a6470" />} label={t("bike.unk")} />
    </Section>);

  // ── 网络情报（配色取自 OoniCountryLayer / FeatureLayers）──
  if (has("osint-ooni") || has("osint-cyber") || has("osint-outages") || has("osint-gdelt") || has("osint-telegram") || has("osint-recon") || has("osint-eonet") || has("news-by-country")) sections.push(
    <Section key="net" title={t("net.title")}>
      {has("osint-ooni") && <>
        <Grad stops={["#12382f", "#1b5a49", "#706124", "#7c472f", "#9b4435"]} labels={[t("net.lo"), t("net.hi")]} />
        <Item swatch={<Dot c="#26353d" />} label={t("net.none")} />
      </>}
      {has("osint-cyber") && <Item swatch={<Dot c="#ff3b3b" stroke="#ff9a9a" />} label={t("net.c2")} />}
      {has("osint-outages") && <Item swatch={<Dot c="#ff6a3a" />} label={t("net.out")} />}
      {has("osint-gdelt") && <Item swatch={<Dot c="#4ad0e6" stroke="#bdf0fa" />} label={t("net.gdelt")} />}
      {has("news-by-country") && <>
        <Item swatch={<Dot c="#ff5e5e" />} label={t("net.newsTierGrad")} />
        <Grad stops={["#ff5e5e", "#ffa940", "#ffd666", "#8c9bab"]} labels={["T1", "T4"]} />
      </>}
      {has("osint-telegram") && <Grad stops={["#4ad0e6", "#e0a020", "#e23b3b"]} labels={[t("net.riskLo"), t("net.riskHi")]} />}
      {has("osint-eonet") && <Item swatch={<Dot c="#ff6a3a" stroke="#ffffff" />} label={t("net.eonet")} />}
      {has("osint-recon") && <>
        <Item swatch={<Dot c="#4dd0ff" stroke="#04121a" />} label={t("net.ip")} />
        <Item swatch={<Dot c="#37e0a0" stroke="#04121a" />} label={t("net.cert")} />
        <Item swatch={<Ring c="#b48cff" />} label={t("net.whois")} />
      </>}
    </Section>);

  // ── 空气质量（US AQI 分级，step 色阶取自 FeatureLayers）──
  if (has("osint-airquality")) sections.push(
    <Section key="aq" title={t("aq.title")}>
      <Grad stops={["#44ff88", "#c8f048", "#ffd040", "#ff8040", "#ff4040", "#a040c0"]} labels={[t("aq.good"), t("aq.bad")]} />
    </Section>);

  // ── 基础设施：机场/港口（配色取自 AirportsLayer / PortsLayer）──
  if (has("infrastructure-airports") || has("infrastructure-ports")) sections.push(
    <Section key="ap" title={t("ap.title")}>
      {has("infrastructure-airports") && <Item swatch={<Dot c="#4f9ec8" stroke="#bfe6ff" />} label={t("ap.apt")} />}
      {has("infrastructure-ports") && <>
        <Item swatch={<Dot c="#1fd17a" stroke="#eafff2" />} label={t("ap.large")} />
        <Item swatch={<Dot c="#33c884" />} label={t("ap.mid")} />
        <Item swatch={<Dot c="#4cc888" />} label={t("ap.small")} />
      </>}
    </Section>);

  // ── 卫星栅格叠加（GIBS 等栅格无统一点色，仅列来源不编造色阶）──
  if (has("night-lights") || has("geology-macrostrat") || has("osint-fires") || has("osint-satellite") || has("osint-ndvi") || has("osint-landcover") || has("osint-landcover-10m") || has("weather-sea-ice")) sections.push(
    <Section key="ras" title={t("ras.title")}>
      {has("geology-macrostrat") && <Item swatch={<span style={{ width: 12, height: 9, background: "linear-gradient(90deg,#E36956,#99C08D,#812B92)", border: "1px solid var(--border-2)", display: "inline-block" }} />} label={t("ras.geo")} />}
      {has("night-lights") && <Item swatch={<span style={{ width: 12, height: 9, background: "linear-gradient(90deg,#0c0c14,#3a3a20,#ffd060)", border: "1px solid var(--border-2)", display: "inline-block" }} />} label={t("ras.night")} />}
      {has("osint-satellite") && <Item swatch={<span style={{ width: 12, height: 9, background: "#1a2a1a", border: "1px solid var(--border-2)", display: "inline-block" }} />} label={t("ras.true")} />}
      {has("osint-fires") && <Item swatch={<span style={{ width: 12, height: 9, background: "#2a1a1a", border: "1px solid var(--border-2)", display: "inline-block" }} />} label={t("ras.fire")} />}
      {has("osint-ndvi") && <Item swatch={<span style={{ width: 12, height: 9, background: "#1a2a10", border: "1px solid var(--border-2)", display: "inline-block" }} />} label={t("ras.ndvi")} />}
      {has("osint-landcover") && <Item swatch={<span style={{ width: 12, height: 9, background: "#2a2a10", border: "1px solid var(--border-2)", display: "inline-block" }} />} label={t("ras.lc")} />}
      {has("osint-landcover-10m") && <Item swatch={<span style={{ width: 12, height: 9, background: "#102a2a", border: "1px solid var(--border-2)", display: "inline-block" }} />} label={t("ras.lc10")} />}
      {has("weather-sea-ice") && <Item swatch={<span style={{ width: 12, height: 9, background: "#d8ecf4", border: "1px solid var(--border-2)", display: "inline-block" }} />} label={t("ras.ice")} />}
    </Section>);

  // ── 气象告警/潮汐（配色取自 WeatherAlertsLayer / TideLayer）──
  if (has("weather-alerts")) sections.push(
    <Section key="wa" title={t("wa.title")}>
      <Grad stops={["#e0c92e", "#e0902e", "#e0301e", "#b10026"]} labels={[t("wa.lo"), t("wa.hi")]} />
    </Section>);
  if (has("weather-tides")) sections.push(
    <Section key="td" title={t("td.title")}><Item swatch={<Dot c="#38d6e0" stroke="#06212a" />} label={t("td.item")} /></Section>);

  // ── 行政区划（配色取自 BoundariesLayer）──
  if (has("grid-timezones")) sections.push(
    <Section key="tz" title={t("tz.title")}>
      <Grad stops={["#7a2ce0", "#2c6ce0", "#2ce0c8", "#e0d02c", "#e0662c", "#e02c6c"]} labels={[t("tz.lo"), t("tz.hi")]} />
      <Item swatch={<Bar c="#ffd60a" dash />} label={t("tz.idl")} />
    </Section>);

  if (has("admin-countries") || has("admin-provinces")) sections.push(
    <Section key="adm" title={t("adm.title")}>
      {has("admin-countries") && <Item swatch={<Bar c="#c8d6e6" />} label={t("adm.c")} />}
      {has("admin-provinces") && <Item swatch={<Bar c="#9fb8d0" dash />} label={t("adm.p")} />}
    </Section>);

  if (has("admin-disputed")) sections.push(
    <Section key="disp" title={t("disp.title")}>
      <Item swatch={<Bar c="#e0a94a" dash />} label={t("disp.item")} />
    </Section>);

  if (has("terrain-rainpath")) sections.push(
    <Section key="rainpath" title={t("rain.title")}>
      <Item swatch={<Bar c="#4ab3ff" />} label={t("rain.flow")} />
      <Item swatch={<Dot c="#9fdcff" stroke="#0b5fa8" />} label={t("rain.end")} />
    </Section>);

  if (has("terrain-hypsometric")) sections.push(
    <Section key="hypso" title={t("hyp.title")}>
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 9, background: "linear-gradient(90deg,#4f8a5b,#d9cf94,#a37650,#fff)" }} />} label={t("hyp.item")} />
    </Section>);

  if (has("space-hf-absorption")) sections.push(
    <Section key="hfabs" title={t("hf.title")}>
      <Grad stops={HAF_STOPS.map(([, c]) => c)} labels={[t("hf.lo"), t("hf.hi")]} />
      <Item swatch={<Dot c="rgba(0,0,0,0)" stroke="#ff4d4f" />} label={t("hf.rx")} />
    </Section>);
  if (has("space-aurora-kp")) sections.push(
    <Section key="aurorakp" title={t("aur.title")}>
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 0, borderTop: "2px dashed #5dff9a" }} />} label={t("aur.eq")} />
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 9, background: "rgba(192,132,252,0.3)" }} />} label={t("aur.cap")} />
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 0, borderTop: "2px dotted #f8fafc" }} />} label={t("aur.pp")} />
    </Section>);
  if (has("weather-lightning")) sections.push(
    <Section key="lightning" title={t("lt.title")}>
      {AGE_COLORS.map((c, i) => <Item key={i} swatch={<Dot c={c} stroke="#06212a" />} label={t(`lt.${i}`)} />)}
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 9, border: "1px dashed #8a99a8" }} />} label={t("lt.note")} />
    </Section>);

  if (has("weather-geosat")) sections.push(
    <Section key="geosat" title={t("geo.title")}>
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 9, background: "linear-gradient(90deg,#1a2a3a,#8fb4d8,#fff)" }} />} label={t("geo.true")} />
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 9, background: "linear-gradient(90deg,#000,#777,#fff)" }} />} label={t("geo.ir")} />
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 9, background: "linear-gradient(90deg,#2a8a3a,#3a5acf,#c04040)" }} />} label={t("geo.rgb")} />
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 9, border: "1px dashed #8a99a8" }} />} label={t("geo.delay")} />
    </Section>);

  if (has("osint-taiwan-adiz")) sections.push(
    <Section key="adiz" title={t("adiz.title")}>
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 9, background: "rgba(224,54,44,0.4)", border: "1px solid #e0362c" }} />} label={t("adiz.pla")} />
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 0, borderTop: "2px dashed #a3241d" }} />} label={t("adiz.balloon")} />
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 9, background: "rgba(246,201,122,0.3)" }} />} label={t("adiz.real")} />
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 0, borderTop: "2px solid #3aa0ff" }} />} label={t("adiz.bound")} />
      <Item swatch={<span style={{ display: "inline-block", width: 14, height: 0, borderTop: "2px dashed #f2a33a" }} />} label={t("adiz.mid")} />
    </Section>);

  if (has("user-pins")) sections.push(
    <Section key="pins" title={t("pins.title")}>
      <Item swatch={<Dot c="#ffd24d" stroke="#3a2a06" />} label={t("pins.item")} />
    </Section>);

  if (has("osint-air-accidents") || has("osint-marine-casualties")) sections.push(
    <Section key="accidents" title={t("acc.title")}>
      {has("osint-air-accidents") && <Item swatch={<Dot c="#ff8a5c" stroke="#ffd2bf" />} label={t("acc.air")} />}
      {has("osint-marine-casualties") && <Item swatch={<Dot c="#4fc3d9" stroke="#bdeef7" />} label={t("acc.sea")} />}
      <Item swatch={<Dot c="#888" />} label={t("acc.size")} />
    </Section>);

  if (has("admin-eez")) sections.push(
    <Section key="eez" title={t("eez.title")}>
      <Item swatch={<Bar c="#4a8f8f" />} label={t("eez.12")} />
      <Item swatch={<Bar c="#1f3d3d" />} label={t("eez.200")} />
      <Item swatch={<Bar c="#2f6b3a" />} label={t("eez.med")} />
      <Item swatch={<Bar c="#3a4ad0" />} label={t("eez.treaty")} />
      <Item swatch={<Bar c="#e0584a" dash />} label={t("eez.disp")} />
      <Item swatch={<Bar c="#9a9a9a" dash />} label={t("eez.base")} />
    </Section>);

  if (has("admin-tianditu-boundary")) sections.push(
    <Section key="tdt" title={t("tdt.title")}>
      <Item swatch={<Bar c="#8ec6ff" />} label={t("tdt.item")} />
    </Section>);

  if (sections.length === 0) return null;

  return (
    <div className="ggip-legend" style={{
      position: "absolute", bottom: 28, left: 52, zIndex: 15,
      background: "var(--bg-1)", color: "var(--text-1)",
      border: "1px solid var(--border)", backdropFilter: "blur(12px)",
      fontFamily: "var(--font-body)", minWidth: 150, maxWidth: 280,
      boxShadow: "var(--shadow-sm)",
    }}>
      <button type="button"
        onClick={() => setCollapsed((c) => !c)}
        aria-expanded={!collapsed}
        style={{
          display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap",
          width: "100%", background: "transparent", border: 0,
          padding: "5px 9px", cursor: "pointer", borderBottom: collapsed ? "none" : "1px solid var(--border)",
          minWidth: 0, gap: 6,
        }}
      >
        <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--text-2)", minWidth: 0 }}>{t("title")}</span>
        <svg aria-hidden="true" width="9" height="9" viewBox="0 0 10 10" fill="none" stroke="var(--text-dim)" strokeWidth="1.4"
          style={{ transform: collapsed ? "rotate(180deg)" : "none" }}><path d="M2,3.5 L5,6.5 L8,3.5" /></svg>
      </button>
      {!collapsed && (
        <div style={{ padding: "8px 9px", maxHeight: "calc(calc(100 * var(--zvh)) - 220px)", overflowY: "auto", minWidth: 0 }}>
          {sections}
        </div>
      )}
    </div>
  );
}
