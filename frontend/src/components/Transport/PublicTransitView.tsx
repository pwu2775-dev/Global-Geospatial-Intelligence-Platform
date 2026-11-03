/** 公共交通专题：复用既有 GTFS 路网与荷兰、芬兰实时信源。 */
import { useCallback, useEffect, useState } from "react";
import apiClient from "../../api/client";
import { usePolling } from "../../hooks/usePolling";
import { useMapStore } from "../../store/mapStore";
import { useTransitStore } from "../../store/transitStore";
import { TransitSection } from "../Analysis/AnalysisPanel";

const MODES: [string, number[]][] = [["公交", [3, 11]], ["地铁", [1]], ["轻轨/有轨电车", [0]], ["铁路", [2]], ["单轨", [12]]];
const control: React.CSSProperties = {background:"var(--bg-2)",color:"var(--text-1)",border:"1px solid var(--border-2)",padding:"5px 7px",fontSize:11};

function LayerSwitch({ id, label, detail }: { id:string; label:string; detail:string }) {
  const on = useMapStore(s => s.activeLayerIds.has(id));
  const toggle = useMapStore(s => s.toggleLayer);
  return <label style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,padding:"8px 0",cursor:"pointer",borderBottom:"1px solid var(--border-2)"}}><span><strong>{label}</strong><small style={{display:"block",color:"var(--text-3)",marginTop:3}}>{detail}</small></span><span className="toggle-switch"><input type="checkbox" aria-label={label} checked={on} onChange={() => toggle(id)}/><span className="toggle-slider" /></span></label>;
}

export default function PublicTransitView() {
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
  return <section aria-label="公共交通专题" style={{fontSize:11}}>
    <strong>公共交通 · 车辆与城市路网</strong>
    <p style={{color:"var(--text-3)",lineHeight:1.6}}>实时数据仅覆盖所列来源，不代表全球总量；荷兰车辆源不保证提供公交、地铁等车型，不能据此拆分车辆数。</p>
    <div className="production-dashboard" style={{padding:0}}><div className="production-metrics">
      <div className="production-metric" style={{border:"1px solid var(--border-2)",background:"var(--bg-2)"}}><span>荷兰实时车辆</span><strong>{stats.nl == null ? "—" : stats.nl.toLocaleString()}</strong><small>{stats.nl == null ? (stats.updated ? "信源不可用" : "加载中…") : "OVapi · 返回车辆"}</small></div>
      <div className="production-metric" style={{border:"1px solid var(--border-2)",background:"var(--bg-2)"}}><span>芬兰实时列车</span><strong>{stats.fi == null ? "—" : stats.fi.toLocaleString()}</strong><small>{stats.fi == null ? (stats.updated ? "信源不可用" : "加载中…") : "Digitraffic · 返回列车"}</small></div>
    </div></div>
    {stats.updated && <p style={{color:"var(--text-3)"}}>最近检查：{stats.updated.toLocaleTimeString()} · 约 30 秒刷新</p>}
    <LayerSwitch id="transit-nl" label="荷兰实时公共交通" detail="OVapi · 覆盖与车型取决于上游"/>
    <LayerSwitch id="trains-fi" label="芬兰实时列车" detail="Digitraffic · 芬兰铁路"/>
    <LayerSwitch id="infrastructure-railways" label="铁路网叠加" detail="OpenRailwayMap · 非实时位置"/>
    <button style={{...control,marginTop:8}} onClick={() => void load()}>刷新实时数据</button>
    <TransitSection />
    {feed && network && <section style={{marginTop:12}}><strong>已加载线路类型</strong><p style={{color:"var(--text-3)",lineHeight:1.6}}>GTFS 代表性线形数量，未发布线形的线路未计入；不是运营车辆数。</p><div className="production-dashboard" style={{padding:0}}><div className="production-metrics">{MODES.map(([name,types]) => <div key={name} className="production-metric" style={{border:"1px solid var(--border-2)"}}><span>{name}</span><strong>{features.filter(f => { const type = f.properties?.route_type; return type !== null && type !== undefined && type !== "" && types.includes(Number(type)); }).length}</strong><small>已返回线形</small></div>)}</div></div></section>}
  </section>;
}
