/**
 * 分析面板——交通实时统计区块。
 * 数据独立拉取（后端 60s/12h 缓存吸收与图层的重复请求），与图层开关互不依赖：
 * 即使地图图层没开，这里也能给出统计读数。地图图层开关只控制落图。
 */

import { textOf, useCatalog, useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6B_ANALYSIS_TEXT } from "../../i18n/catalogs/p6bAnalysis";
import { TRANSPORT_SECTION_TEXT } from "../../i18n/catalogs/transportSectionUi";
import { useCallback, useEffect, useState } from "react";
import { TrainFront } from "lucide-react";
import AnnualTransportStatistics from "../common/AnnualTransportStatistics";
import apiClient from "../../api/client";
import { useMapStore } from "../../store/mapStore";
import { usePolling } from "../../hooks/usePolling";
import {
  summarizeOperators, summarizePorts, summarizeTrainSpeeds,
  type OperatorRow, type PortActivitySummary, type TrainSpeedSummary,
} from "../../utils/transportStats";

const segBtn = (active: boolean): React.CSSProperties => ({
  flex: 1, padding: "6px 4px", fontSize: 11, cursor: "pointer",
  fontWeight: active ? 700 : 400,
  border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`,
  background: active ? "var(--accent-dim)" : "transparent",
  color: "var(--text-2)",
});

function Hint({ text }: { text: string }) {
  return (
    <div style={{ fontSize: 10, lineHeight: 1.6, color: "var(--elevated)", borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginTop: 6 }}>
      {text}
    </div>
  );
}

function Kpi({ value, label }: { value: string; label: string }) {
  return (
    <div style={{ padding: "7px 6px", minWidth: 0, borderRight: "1px solid var(--border-2)", textAlign: "center" }}>
      <div style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)", fontSize: 13, fontWeight: 700 }}>{value}</div>
      <div style={{ color: "var(--text-3)", fontSize: 8, marginTop: 2 }}>{label}</div>
    </div>
  );
}

function BarRow({ label, value, max, suffix }: { label: string; value: number; max: number; suffix?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "2px 0", fontSize: 9 }}>
      <span style={{ width: 92, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--text-2)", flexShrink: 0 }} title={label}>{label}</span>
      <div style={{ flex: 1, height: 8, background: "var(--bg-2)", border: "1px solid var(--border-2)", minWidth: 0 }}>
        <div style={{ width: `${max > 0 ? Math.max(2, (value / max) * 100) : 0}%`, height: "100%", background: "var(--accent)", opacity: 0.7 }} />
      </div>
      <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)", flexShrink: 0 }}>{value.toLocaleString()}{suffix ?? ""}</span>
    </div>
  );
}

type Tab = "ports" | "nl" | "fi";
const TABS: Tab[] = ["ports", "nl", "fi"];
const TAB_KEY: Record<Tab, string> = { ports: "tr.tab.ports", nl: "tr.tab.nl", fi: "tr.tab.fi" };
const at = (id: string) => textOf(currentLanguage(), P6B_ANALYSIS_TEXT[id], "p6bAnalysis", id);

export default function TransportSection() {
  const tx = usePanelCatalog(TRANSPORT_SECTION_TEXT, "transportSectionUi");
  const ta = useCatalog(P6B_ANALYSIS_TEXT, "p6bAnalysis");
  const toggleLayer = useMapStore((s) => s.toggleLayer);
  const portsLayerOn = useMapStore((s) => s.activeLayerIds.has("transport-ports"));
  const nlLayerOn = useMapStore((s) => s.activeLayerIds.has("transit-nl"));
  const fiLayerOn = useMapStore((s) => s.activeLayerIds.has("trains-fi"));
  const flyTo = useMapStore((s) => s.flyTo);

  const [tab, setTab] = useState<Tab>("ports");
  const [ports, setPorts] = useState<PortActivitySummary | null>(null);
  const [operators, setOperators] = useState<OperatorRow[] | null>(null);
  const [trains, setTrains] = useState<TrainSpeedSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);

  const loadAll = useCallback(async () => {
    const results = await Promise.allSettled([
      apiClient.get("/transport/ports/activity", { timeout: 120000 }),
      apiClient.get("/transport/transit/vehicles"),
      apiClient.get("/transport/trains/finland"),
    ]);
    const nextError: string[] = [];
    if (results[0].status === "fulfilled") {
      setPorts(summarizePorts((results[0].value.data as GeoJSON.FeatureCollection).features || []));
    } else {
      nextError.push(at("tr.err.portwatch"));
    }
    if (results[1].status === "fulfilled") {
      setOperators(summarizeOperators((results[1].value.data as GeoJSON.FeatureCollection).features || []));
    } else {
      nextError.push(at("tr.err.ovapi"));
    }
    if (results[2].status === "fulfilled") {
      setTrains(summarizeTrainSpeeds((results[2].value.data as GeoJSON.FeatureCollection).features || []));
    } else {
      nextError.push(at("tr.err.digitraffic"));
    }
    setError(nextError.length ? nextError.join(" · ") : null);
    setUpdatedAt(Date.now());
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);
  // 车辆/列车是活数据：30 秒刷新（港口后端缓存 12h，重复拉取由缓存吸收）
  usePolling(loadAll, 30000);

  return (
    <div style={{ marginTop: 20 }}>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}><TrainFront size={12} strokeWidth={1.8} />{tx("liveTransport")}</div>

      <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", gap: 10, padding: "6px 0" }}>
        <div>
          <div style={{ fontSize: 12, color: "var(--text-1)" }}>{ta("tr.showPortVessels")}</div>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>{ta("tr.portSource")}</div>
        </div>
        <div className="toggle-switch" style={{ flexShrink: 0 }}>
          <input type="checkbox" checked={portsLayerOn} onChange={() => toggleLayer("transport-ports")} />
          <span className="toggle-slider" />
        </div>
      </label>
      <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", gap: 10, padding: "6px 0" }}>
        <div>
          <div style={{ fontSize: 12, color: "var(--text-1)" }}>{ta("tr.showNlVehicles")}</div>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>{ta("tr.nlSource")}</div>
        </div>
        <div className="toggle-switch" style={{ flexShrink: 0 }}>
          <input type="checkbox" checked={nlLayerOn} onChange={() => toggleLayer("transit-nl")} />
          <span className="toggle-slider" />
        </div>
      </label>
      <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", gap: 10, padding: "6px 0" }}>
        <div>
          <div style={{ fontSize: 12, color: "var(--text-1)" }}>{ta("tr.showFiTrains")}</div>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>{ta("tr.fiSource")}</div>
        </div>
        <div className="toggle-switch" style={{ flexShrink: 0 }}>
          <input type="checkbox" checked={fiLayerOn} onChange={() => toggleLayer("trains-fi")} />
          <span className="toggle-slider" />
        </div>
      </label>

      <div style={{ display: "flex", gap: 1, marginTop: 10 }}>
        {TABS.map((id) => (
          <button key={id} onClick={() => setTab(id)} style={segBtn(tab === id)}>{ta(TAB_KEY[id])}</button>
        ))}
      </div>

      {error ? <Hint text={ta("tr.hint.partial", { error })} /> : null}

      {tab === "ports" && (
        <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 10px", marginTop: 8 }}>
          {!ports ? (
            <div style={{ fontSize: 10, color: "var(--text-3)" }}>
              {error ? tx("unavailable") : tx("pullingGlobalPortData")}
            </div>
          ) : (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", border: "1px solid var(--border-2)", marginBottom: 8 }}>
                <Kpi value={ports.totalVessels.toLocaleString()} label={tx("totalVesselsInPort")} />
                <Kpi value={ports.portCount.toLocaleString()} label={tx("coveredPorts")} />
                <Kpi value={`${ports.totalVessels ? ((ports.containerVessels / ports.totalVessels) * 100).toFixed(0) : 0}%`} label={tx("percentageContainerShips")} />
              </div>
              <div style={{ fontSize: 9, color: "var(--text-3)", margin: "6px 0 3px" }}>{tx("vesselsInPortBuckets")}</div>
              {ports.buckets.map((b) => (
                <BarRow key={b.label} label={b.label} value={b.count} max={ports.portCount} />
              ))}
              <div style={{ fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>{tx("top10Ports")}</div>
              {ports.top.map((p) => (
                <button
                  key={p.name}
                  onClick={() => flyTo(p.lat, p.lon, 9)}
                  title={tx("vesselsInPortFormat", { v1: String(p.name), v2: String(p.country), v3: String(p.vessels.toLocaleString()) })}
                  style={{
                    display: "flex", alignItems: "center", gap: 6, width: "100%", padding: "3px 0",
                    fontSize: 9, cursor: "pointer", background: "transparent", border: "none",
                    color: "var(--text-2)", textAlign: "left",
                  }}
                >
                  <span style={{ width: 92, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flexShrink: 0 }}><span style={{ color: "var(--text-1)" }}>{p.name}</span> <span style={{ color: "var(--text-3)" }}>{p.country}</span></span>
                  <div style={{ flex: 1, height: 8, background: "var(--bg-0)", border: "1px solid var(--border-2)", minWidth: 0 }}>
                    <div style={{ width: `${Math.max(2, (p.vessels / ports.top[0].vessels) * 100)}%`, height: "100%", background: "var(--accent)", opacity: 0.75 }} />
                  </div>
                  <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)", flexShrink: 0 }}>{p.vessels.toLocaleString()}</span>
                </button>
              ))}
              <Hint text={ta("tr.hint.ports")} />
            </>
          )}
        </div>
      )}

      {tab === "nl" && (
        <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 10px", marginTop: 8 }}>
          {!operators ? (
            <div style={{ fontSize: 10, color: "var(--text-3)" }}>{error ? tx("unavailable") : tx("pullingData")}</div>
          ) : (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", border: "1px solid var(--border-2)", marginBottom: 8 }}>
                <Kpi value={operators.reduce((s, o) => s + o.count, 0).toLocaleString()} label={ta("tr.kpi.online")} />
                <Kpi value={String(operators.length)} label={ta("tr.kpi.operators")} />
                <Kpi value={(operators[0]?.operator || "—")} label={ta("tr.kpi.largestFleet")} />
              </div>
              <div style={{ fontSize: 9, color: "var(--text-3)", margin: "6px 0 3px" }}>{ta("tr.byOperator")}</div>
              {operators.slice(0, 10).map((o) => (
                <BarRow key={o.operator} label={o.operator} value={o.count} max={operators[0]?.count || 1} />
              ))}
              <Hint text={ta("tr.hint.nl")} />
            </>
          )}
        </div>
      )}

      {tab === "fi" && (
        <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 10px", marginTop: 8 }}>
          {!trains ? (
            <div style={{ fontSize: 10, color: "var(--text-3)" }}>{error ? tx("unavailable") : tx("pullingData")}</div>
          ) : (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", border: "1px solid var(--border-2)", marginBottom: 8 }}>
                <Kpi value={trains.total.toLocaleString()} label={ta("tr.kpi.enRoute")} />
                <Kpi value={trains.moving.toLocaleString()} label={tx("inTransit")} />
                <Kpi value={`${trains.avgSpeed.toFixed(0)} km/h`} label={tx("averageSpeed")} />
              </div>
              <div style={{ fontSize: 9, color: "var(--text-3)", margin: "6px 0 3px" }}>{tx("speedDistribution")}</div>
              {trains.buckets.map((b) => (
                <BarRow key={b.label} label={b.label} value={b.count} max={trains.total} />
              ))}
              <Hint text={ta("tr.hint.fi")} />
            </>
          )}
        </div>
      )}

      <AnnualTransportStatistics />
      <div style={{ fontSize: 9, lineHeight: 1.55, color: "var(--text-3)", marginTop: 9, paddingTop: 7, borderTop: "1px solid var(--border)" }}>
        <div>
          {tx("data")}<a href="https://portwatch.imf.org/" target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>PortWatch (IMF)</a>
           · <a href="https://gtfs.ovapi.nl/" target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>OVapi</a>
           · <a href="https://www.digitraffic.fi/en/" target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>Digitraffic</a>
          {updatedAt ? <span style={{ color: "var(--text-faint)" }}> {" " + tx("updatedOn") + " "} {new Date(updatedAt).toLocaleTimeString("zh-CN", { hour12: false })}</span> : null}
        </div>
      </div>
    </div>
  );
}
