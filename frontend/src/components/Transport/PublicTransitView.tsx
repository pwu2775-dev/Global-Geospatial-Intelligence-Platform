/**
 * 公共交通专题：复用既有 GTFS 路网与荷兰、芬兰实时信源。
 *
 * 多语言：文案走 PUBLIC_TRANSIT_TEXT 三语目录（useCatalog 渲染期取词，模块
 * 顶层绝不调用）；GTFS route_type 分组按组 id 用 TRANSIT_MODE_TEXT 映射；
 * 信源名（OVapi / Digitraffic / OpenRailwayMap）保留原文。
 */

import { useCallback, useEffect, useState } from "react";
import apiClient from "../../api/client";
import { usePolling } from "../../hooks/usePolling";
import { useMapStore } from "../../store/mapStore";
import { useTransitStore } from "../../store/transitStore";
import { useCatalog } from "../../i18n/catalog";
import { useLanguage } from "../../i18n";
import { formatNumber } from "../../i18n/format";
import { PUBLIC_TRANSIT_TEXT, TRANSIT_MODE_TEXT } from "../../i18n/catalogs/transportPanelUi";
import { TransitSection } from "../Analysis/AnalysisPanel";

// GTFS route_type 组：[组 id, route_type 集合]。名称按组 id 走 TRANSIT_MODE_TEXT。
const MODES: [string, number[]][] = [["bus", [3, 11]], ["metro", [1]], ["tram", [0]], ["rail", [2]], ["monorail", [12]]];
const control: React.CSSProperties = {background:"var(--bg-2)",color:"var(--text-1)",border:"1px solid var(--border-2)",padding:"5px 7px",fontSize:11};

function LayerSwitch({ id, label, detail }: { id:string; label:string; detail:string }) {
  const on = useMapStore(s => s.activeLayerIds.has(id));
  const toggle = useMapStore(s => s.toggleLayer);
  return <label style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,padding:"8px 0",cursor:"pointer",borderBottom:"1px solid var(--border-2)"}}><span><strong>{label}</strong><small style={{display:"block",color:"var(--text-3)",marginTop:3}}>{detail}</small></span><span className="toggle-switch"><input type="checkbox" aria-label={label} checked={on} onChange={() => toggle(id)}/><span className="toggle-slider" /></span></label>;
}

export default function PublicTransitView() {
  const tx = useCatalog(PUBLIC_TRANSIT_TEXT, "transportPanel");
  const language = useLanguage();
  const [stats, setStats] = useState<{nl:number|null; fi:number|null; updated:Date|null}>({nl:null,fi:null,updated:null});
  const network = useTransitStore(s => s.network);
  const feed = useTransitStore(s => s.selectedFeedId);
  const load = useCallback(async () => {
    const [nl, fi] = await Promise.allSettled([apiClient.get("/transport/transit/vehicles"), apiClient.get("/transport/trains/finland")]);
    const count = (r: PromiseSettledResult<{data: GeoJSON.FeatureCollection}>) => r.status === "fulfilled" && Array.isArray(r.value.data?.features) ? r.value.data.features.length : null;
    setStats({nl:count(nl),fi:count(fi),updated:new Date()});
  }, []);
  useEffect(() => { void load(); }, [load]);
  usePolling(load, 30000, {immediate:false});
  const features = network?.features ?? [];
  return <section aria-label={tx("ariaPublicTransit")} style={{fontSize:11}}>
    <strong>{tx("title")}</strong>
    <p style={{color:"var(--text-3)",lineHeight:1.6}}>{tx("intro")}</p>
    <div className="production-dashboard" style={{padding:0}}><div className="production-metrics">
      <div className="production-metric" style={{border:"1px solid var(--border-2)",background:"var(--bg-2)"}}><span>{tx("nlLiveVehicles")}</span><strong>{stats.nl == null ? "—" : formatNumber(stats.nl, language)}</strong><small>{stats.nl == null ? (stats.updated ? tx("sourceUnavailable") : tx("loadingShort")) : tx("ovapiReturned")}</small></div>
      <div className="production-metric" style={{border:"1px solid var(--border-2)",background:"var(--bg-2)"}}><span>{tx("fiLiveTrains")}</span><strong>{stats.fi == null ? "—" : formatNumber(stats.fi, language)}</strong><small>{stats.fi == null ? (stats.updated ? tx("sourceUnavailable") : tx("loadingShort")) : tx("digitrafficReturned")}</small></div>
    </div></div>
    {stats.updated && <p style={{color:"var(--text-3)"}}>{tx("lastChecked", {time: stats.updated.toLocaleTimeString(language, {hour12: false})})}</p>}
    <LayerSwitch id="transit-nl" label={tx("nlTransitLabel")} detail={tx("nlTransitDetail")} />
    <LayerSwitch id="trains-fi" label={tx("fiTrainsLabel")} detail={tx("fiTrainsDetail")} />
    <LayerSwitch id="infrastructure-railways" label={tx("railwaysOverlayLabel")} detail={tx("railwaysOverlayDetail")} />
    <button style={{...control,marginTop:8}} onClick={() => void load()}>{tx("refreshLiveData")}</button>
    <TransitSection />
    {feed && network && <section style={{marginTop:12}}><strong>{tx("loadedRouteTypes")}</strong><p style={{color:"var(--text-3)",lineHeight:1.6}}>{tx("routeTypesNote")}</p><div className="production-dashboard" style={{padding:0}}><div className="production-metrics">{MODES.map(([modeId,types]) => { const row = TRANSIT_MODE_TEXT[modeId]; const name = row ? (row[language] || row["zh-CN"]) : modeId; return <div key={modeId} className="production-metric" style={{border:"1px solid var(--border-2)"}}><span>{name}</span><strong>{formatNumber(features.filter(f => { const type = f.properties?.route_type; return type !== null && type !== undefined && type !== "" && types.includes(Number(type)); }).length, language)}</strong><small>{tx("geometriesReturned")}</small></div>; })}</div></div></section>}
  </section>;
}
