/**
 * 侧栏「能源」面板：美国精选平衡区域(BA)实时负荷/发电构成、英国全国口径、
 * 全球电网分区名录（无实时数据，仅供检索参考——如实标注，不编造数值）；
 * 另追加油气与燃料、全球能源结构（EIA/OWID/World Bank）、点位可再生资源三块。
 *
 * 与地图联动：点击列表行会 flyTo 该点位并高亮 PowerLiveLayer 的地图标注；
 * 点击地图标注同样会写入 usePowerStore 的 selected，反向展开面板对应行。
 */

import { useEffect, useState, type ReactNode } from "react";
import SolarOpenButton from "../Space/SolarOpenButton";
import apiClient from "../../api/client";
import { useMapStore } from "../../store/mapStore";
import { usePowerStore, type PowerUsRegion } from "../../store/powerStore";
import FuelsSection from "./FuelsSection";
import WorldEnergySection from "./WorldEnergySection";
import RenewableResourceSection from "./RenewableResourceSection";
import PowerPlantsSection from "./PowerPlantsSection";

export default function PowerPanel() {
  return (
    <div>
      <SolarOpenButton tab="daylight" label="太阳日照 / 历史辐照分析" />
      <UsSection />
      <UkSection />
      <ZonesSection />
      <FuelsSection />
      <WorldEnergySection />
      <RenewableResourceSection />
      <PowerPlantsSection />
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.04em", color: "var(--text-2)" }}>{title}</span>
        {note && <span style={{ fontSize: 9, color: "var(--text-3)" }}>{note}</span>}
      </div>
      {children}
    </div>
  );
}

function Hint({ text }: { text: string }) {
  return <div style={{ fontSize: 10.5, color: "var(--text-3)", padding: "6px 2px" }}>{text}</div>;
}

// ── 燃料构成条形图（美国传 MWh 绝对值，英国传百分比，共用一套简单条形展示） ──
function FuelBars({ items, unit }: { items: { fuel?: string; name?: string; value?: number; perc?: number }[]; unit: "MWh" | "%" }) {
  const rows = items
    .map((it) => ({ label: it.name ?? it.fuel ?? "?", val: unit === "%" ? (it.perc ?? 0) : (it.value ?? 0) }))
    .sort((a, b) => b.val - a.val);
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.val)));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      {rows.map((r) => (
        <div key={r.label} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 9.5 }}>
          <span style={{
            width: 74, flexShrink: 0, color: "var(--text-3)",
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }}>{r.label}</span>
          <div style={{ flex: 1, height: 6, background: "var(--border-2)", position: "relative" }}>
            <div style={{
              position: "absolute", inset: 0, width: `${Math.min(100, (Math.abs(r.val) / max) * 100)}%`,
              background: "var(--accent)",
            }} />
          </div>
          <span style={{ width: unit === "%" ? 34 : 60, textAlign: "right", color: "var(--text-2)" }}>
            {unit === "%" ? `${r.val.toFixed(1)}%` : Math.round(r.val).toLocaleString("zh-CN")}
          </span>
        </div>
      ))}
    </div>
  );
}

// ── 美国：精选 40 个平衡区域(BA) ─────────────────────────────────────────────
function UsSection() {
  const regions = usePowerStore((s) => s.regions);
  const setRegions = usePowerStore((s) => s.setRegions);
  const usData = usePowerStore((s) => s.usData);
  const setUsData = usePowerStore((s) => s.setUsData);
  const selected = usePowerStore((s) => s.selected);
  const setSelected = usePowerStore((s) => s.setSelected);
  const flyTo = useMapStore((s) => s.flyTo);
  const [loadingBa, setLoadingBa] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (regions.length) return;
    apiClient.get("/power/us/regions").then((r) => setRegions(r.data?.regions ?? [])).catch(() => { /* 下方列表保持空态 */ });
  }, [regions.length, setRegions]);

  const selectedBa = selected?.startsWith("US:") ? selected.slice(3) : null;
  const q = query.trim().toLowerCase();
  const shown = q ? regions.filter((r) => r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q)) : regions;

  const openRegion = (r: PowerUsRegion) => {
    setSelected(`US:${r.id}`);
    flyTo(r.lat, r.lon, 6);
    if (usData[r.id]) return;
    setLoadingBa(r.id);
    apiClient.get("/power/us", { params: { ba: r.id } })
      .then((res) => setUsData(r.id, res.data))
      .catch(() => setUsData(r.id, { enabled: false, note: "请求失败，请稍后重试" }))
      .finally(() => setLoadingBa((cur) => (cur === r.id ? null : cur)));
  };

  return (
    <Section title="美国 · 平衡区域(BA)" note="EIA·逐小时·40区">
      <input
        value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索区域名称/代码…"
        style={{
          width: "100%", boxSizing: "border-box", padding: "5px 7px", marginBottom: 6,
          background: "var(--bg-2, #10161f)", border: "1px solid var(--border-2)", color: "var(--text-1)", fontSize: 11,
        }}
      />
      <div style={{ maxHeight: 220, overflowY: "auto", border: "1px solid var(--border-2)" }}>
        {shown.length === 0 && <Hint text={regions.length ? "无匹配区域" : "加载中…"} />}
        {shown.map((r) => {
          const active = selectedBa === r.id;
          const data = usData[r.id];
          return (
            <div key={r.id}>
              <div
                onClick={() => openRegion(r)}
                style={{
                  display: "flex", justifyContent: "space-between", alignItems: "center",
                  padding: "6px 8px", cursor: "pointer", fontSize: 11,
                  background: active ? "var(--accent-dim)" : "transparent",
                  color: active ? "var(--accent-hi)" : "var(--text-1)",
                  borderBottom: "1px solid var(--border-2)",
                }}
              >
                <span>{r.name}</span>
                <span style={{ fontSize: 9, color: "var(--text-3)" }}>{r.id}</span>
              </div>
              {active && (
                <div style={{ padding: "6px 8px 8px", background: "var(--bg-2, #10161f)", borderBottom: "1px solid var(--border-2)" }}>
                  {loadingBa === r.id && <Hint text="加载中…" />}
                  {loadingBa !== r.id && data?.enabled === false && <Hint text={data.note || "数据不可用"} />}
                  {loadingBa !== r.id && data?.enabled && (
                    <>
                      {data.demand && (
                        <div style={{ fontSize: 10.5, color: "var(--text-2)", marginBottom: 4 }}>
                          实时负荷：<strong>{Math.round(data.demand.value).toLocaleString("zh-CN")}</strong> MWh
                          <span style={{ color: "var(--text-3)" }}> ({data.demand.period})</span>
                        </div>
                      )}
                      {(data.generation ?? []).length > 0 && <FuelBars items={data.generation!} unit="MWh" />}
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Section>
  );
}

// ── 英国：全国口径 ───────────────────────────────────────────────────────────
function UkSection() {
  const ukData = usePowerStore((s) => s.ukData);
  const setUkData = usePowerStore((s) => s.setUkData);
  const selected = usePowerStore((s) => s.selected);
  const setSelected = usePowerStore((s) => s.setSelected);
  const flyTo = useMapStore((s) => s.flyTo);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient.get("/power/uk")
      .then((r) => setUkData(r.data))
      .catch(() => setUkData({ enabled: false, note: "请求失败，请稍后重试" }))
      .finally(() => setLoading(false));
  }, [setUkData]);

  const active = selected === "UK";

  return (
    <Section title="英国 · 全国口径" note="Carbon Intensity·免密钥·30分钟结算周期">
      <div
        onClick={() => { setSelected("UK"); flyTo(52.489, -1.898, 5); }}
        style={{
          padding: "8px 9px", cursor: "pointer",
          border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`,
          background: active ? "var(--accent-dim)" : "var(--bg-2, #10161f)",
        }}
      >
        {loading && <Hint text="加载中…" />}
        {!loading && ukData?.enabled === false && <Hint text={ukData.note || "数据不可用"} />}
        {!loading && ukData?.enabled && (
          <>
            <div style={{ fontSize: 10.5, color: "var(--text-2)", marginBottom: 4 }}>
              实时碳强度：<strong>{ukData.intensity?.actual ?? "—"}</strong> gCO₂eq/kWh
              {ukData.intensity?.index && <span style={{ color: "var(--text-3)" }}> ({ukData.intensity.index})</span>}
            </div>
            {(ukData.generation ?? []).length > 0 && <FuelBars items={ukData.generation!} unit="%" />}
          </>
        )}
      </div>
    </Section>
  );
}

// ── 全球其余地区：仅名录，无实时数据（如实标注，不编造数值，不上地图） ──────
function ZonesSection() {
  const zones = usePowerStore((s) => s.zones);
  const zonesLoaded = usePowerStore((s) => s.zonesLoaded);
  const setZones = usePowerStore((s) => s.setZones);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open || zonesLoaded) return;
    setLoading(true);
    apiClient.get("/power/zones")
      .then((r) => { if (r.data?.enabled) setZones(r.data.zones ?? []); else setFailed(true); })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, [open, zonesLoaded, setZones]);

  const q = query.trim().toLowerCase();
  const shown = q ? zones.filter((z) => z.zoneName.toLowerCase().includes(q)) : zones;

  return (
    <Section title="全球电网分区名录" note="Electricity Maps 免费层·仅名称">
      <div
        onClick={() => setOpen((o) => !o)}
        style={{ fontSize: 10.5, color: "var(--accent-hi)", cursor: "pointer", marginBottom: open ? 6 : 0 }}
      >
        {open ? "收起 ▲" : "展开查看约 350 个分区名称 ▼"}
      </div>
      {open && (
        <>
          <Hint text="以下分区仅有名称，免费层不含实时强度/发电构成端点，点击不会跳转地图——如实标注，避免误导为已支持实时数据。" />
          <input
            value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索分区名称…"
            style={{
              width: "100%", boxSizing: "border-box", padding: "5px 7px", margin: "6px 0",
              background: "var(--bg-2, #10161f)", border: "1px solid var(--border-2)", color: "var(--text-1)", fontSize: 11,
            }}
          />
          {loading && <Hint text="加载中…" />}
          {failed && <Hint text="分区目录请求失败" />}
          {!loading && !failed && (
            <div style={{ maxHeight: 180, overflowY: "auto", border: "1px solid var(--border-2)" }}>
              {shown.map((z) => (
                <div key={z.zoneKey} style={{ padding: "4px 8px", fontSize: 10, color: "var(--text-3)", borderBottom: "1px solid var(--border-2)" }}>
                  {z.zoneName}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Section>
  );
}
