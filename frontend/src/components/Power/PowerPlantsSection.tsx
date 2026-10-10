/**
 * 「能源」面板 · 全球电厂清单（WRI 快照库，免密钥）。
 *
 * 口径必须写清楚：这是**快照库，不是实时**。每座电厂有 `year_of_capacity_data`
 * （装机数据截至该年份），顶部提示如实标注。筛选面（燃料/国家）来自 `/power/plants/facets`，
 * 燃料中文名一律用后端返回的 `label`，**前端不硬编码燃料表**。
 *
 * 三条底线：
 *   · `capacity_mw` / `year_of_capacity_data` 为 `null` 显示 `—`，**绝不显示 0**。
 *   · 只有 `lat`/`lon` 都存在才能 flyTo；无坐标标「无坐标」，**绝不回落 (0,0)**。
 *   · 抓取失败是「暂不可用」，与「没有匹配的电厂」区分开。
 */

import { useEffect, useRef, useState } from "react";
import {
  fetchPowerPlants, fetchPowerPlantsFacets,
  type PowerPlant, type PowerPlantQuery, type PowerPlantsFacets,
} from "../../api/marineEnergy";
import { useMapStore } from "../../store/mapStore";

const PAGE = 50;

const ctlStyle: React.CSSProperties = {
  fontSize: 11, background: "var(--bg-2, #10161f)", color: "var(--text-1)",
  border: "1px solid var(--border-2)", outline: "none", padding: "4px 6px",
  boxSizing: "border-box",
};

function fmtCap(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return `${v.toLocaleString("zh-CN", { maximumFractionDigits: 1 })} MW`;
}

export default function PowerPlantsSection() {
  const [facets, setFacets] = useState<PowerPlantsFacets | null>(null);
  const [facetsError, setFacetsError] = useState<string | null>(null);

  const [country, setCountry] = useState("");
  const [fuel, setFuel] = useState("");
  const [minCap, setMinCap] = useState("");
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");

  const [items, setItems] = useState<PowerPlant[]>([]);
  const [total, setTotal] = useState(0);
  const [attribution, setAttribution] = useState("");
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const seq = useRef(0);

  // 筛选面（燃料/国家）
  useEffect(() => {
    let alive = true;
    fetchPowerPlantsFacets()
      .then((d) => { if (alive) { setFacets(d); if (d.error) setFacetsError(d.error); } })
      .catch((e: any) => { if (alive) setFacetsError(e?.message || "电厂筛选面不可用"); });
    return () => { alive = false; };
  }, []);

  // 名称关键字去抖
  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 250);
    return () => clearTimeout(t);
  }, [qInput]);

  const minCapNum = minCap.trim() === "" ? undefined : Number(minCap);

  const buildParams = (offset: number): PowerPlantQuery => {
    const params: PowerPlantQuery = { limit: PAGE, offset };
    if (country) params.country = country;
    if (fuel) params.fuel = fuel;
    if (minCapNum !== undefined && Number.isFinite(minCapNum)) params.min_capacity = minCapNum;
    if (q) params.q = q;
    return params;
  };

  useEffect(() => {
    const mine = ++seq.current;
    setState("loading");
    fetchPowerPlants(buildParams(0))
      .then((r) => {
        if (mine !== seq.current) return;
        setItems(r.items ?? []);
        setTotal(r.total ?? 0);
        setAttribution(r.attribution ?? "");
        setState("ok");
      })
      .catch((e: any) => {
        if (mine !== seq.current) return;
        setError(e?.response?.data?.error || e?.message || "全球电厂清单请求失败");
        setState("error");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [country, fuel, minCap, q]);

  const loadMore = () => {
    const mine = seq.current;
    setMore(true);
    fetchPowerPlants(buildParams(items.length))
      .then((r) => {
        if (mine !== seq.current) return;
        setItems((prev) => [...prev, ...(r.items ?? [])]);
        setTotal(r.total ?? 0);
        if (r.attribution) setAttribution(r.attribution);
      })
      .catch(() => { /* 失败就停在当前页，不谎报已加载 */ })
      .finally(() => { if (mine === seq.current) setMore(false); });
  };

  const fuelLabels: Record<string, string> = {};
  for (const f of facets?.fuels ?? []) fuelLabels[f.fuel] = f.label;

  const canMore = state === "ok" && items.length > 0 && items.length < total;

  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.04em", color: "var(--text-2)" }}>全球电厂清单</span>
        <span style={{ fontSize: 9, color: "var(--text-3)" }}>WRI·快照库</span>
      </div>

      <div style={{ fontSize: 10, lineHeight: 1.6, color: "var(--text-3)", borderLeft: "2px solid var(--border-2)", paddingLeft: 6, margin: "5px 0" }}>
        全球电厂清单 · WRI 快照库，装机数据截至各电厂 year_of_capacity_data（实测约 2000–2019），非实时。
      </div>

      <div style={{ display: "flex", gap: 6, marginBottom: 5 }}>
        <select
          aria-label="国家" value={country} onChange={(e) => setCountry(e.target.value)}
          style={{ ...ctlStyle, flex: 1, minWidth: 0 }}
        >
          <option value="">全部国家</option>
          {(facets?.countries ?? []).map((c) => (
            <option key={c.code} value={c.code}>{c.country}</option>
          ))}
        </select>
        <select
          aria-label="燃料" value={fuel} onChange={(e) => setFuel(e.target.value)}
          style={{ ...ctlStyle, flex: 1, minWidth: 0 }}
        >
          <option value="">全部燃料</option>
          {(facets?.fuels ?? []).map((f) => (
            <option key={f.fuel} value={f.fuel}>{f.label}</option>
          ))}
        </select>
      </div>
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <input
          type="number" aria-label="最小容量" placeholder="最小容量(MW)" value={minCap}
          onChange={(e) => setMinCap(e.target.value)}
          style={{ ...ctlStyle, width: 104, flexShrink: 0 }}
        />
        <input
          aria-label="名称关键字" placeholder="电厂名称关键字…" value={qInput}
          onChange={(e) => setQInput(e.target.value)}
          style={{ ...ctlStyle, flex: 1, minWidth: 0 }}
        />
      </div>

      {facetsError && <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 4 }}>筛选面不可用：{facetsError}</div>}

      {state === "loading" && <div style={{ fontSize: 10.5, color: "var(--text-3)", padding: "4px 2px" }}>加载电厂清单…</div>}
      {state === "error" && (
        <div style={{ fontSize: 11, color: "var(--critical)", lineHeight: 1.7 }}>
          全球电厂清单暂不可用：{error ?? "未知错误"}（这与「没有匹配的电厂」不同）
        </div>
      )}

      {state === "ok" && (
        <>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 4 }}>
            共 {total.toLocaleString("zh-CN")} 座，已显示 {items.length.toLocaleString("zh-CN")} 座（按装机容量降序）
          </div>
          {items.length === 0 && (
            <div style={{ fontSize: 11, color: "var(--text-3)", padding: "6px 2px" }}>没有匹配的电厂。</div>
          )}
          {items.map((p, idx) => {
            const locatable = p.lat !== null && p.lon !== null;
            return (
              <button
                key={`${p.country}-${p.name}-${idx}`}
                type="button" disabled={!locatable}
                title={locatable ? "在地图上定位" : "上游未给该电厂坐标，无法定位"}
                onClick={locatable ? () => useMapStore.getState().flyTo(p.lat as number, p.lon as number, 6) : undefined}
                style={{
                  display: "flex", gap: 8, alignItems: "center", width: "100%", textAlign: "left",
                  padding: "5px 2px", font: "inherit", fontSize: 10.5,
                  background: "transparent", border: "none", borderBottom: "1px solid var(--border-2)",
                  cursor: locatable ? "pointer" : "default", color: "var(--text-2)",
                }}
              >
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", color: "var(--text-1)", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {p.name}
                  </span>
                  <span style={{ display: "block", fontSize: 9, color: "var(--text-3)" }}>
                    {p.country_long || p.country} · {fuelLabels[p.primary_fuel] ?? p.primary_fuel}
                    {" · "}{p.year_of_capacity_data === null ? "—" : p.year_of_capacity_data}
                  </span>
                </span>
                <span style={{ flexShrink: 0, fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--accent-hi)", textAlign: "right" }}>
                  {fmtCap(p.capacity_mw)}
                </span>
                {!locatable && <span style={{ flexShrink: 0, fontSize: 9, color: "var(--text-3)" }}>无坐标</span>}
              </button>
            );
          })}
          {canMore && (
            <button
              onClick={loadMore} disabled={more}
              style={{
                marginTop: 6, width: "100%", padding: "6px 4px", font: "inherit", fontSize: 10.5,
                cursor: more ? "default" : "pointer", background: "transparent",
                color: "var(--text-2)", border: "1px solid var(--border-2)",
              }}
            >
              {more ? "加载中…" : `显示更多（还有 ${(total - items.length).toLocaleString("zh-CN")} 座）`}
            </button>
          )}
        </>
      )}

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        {attribution || facets?.attribution || "World Resources Institute Global Power Plant Database · CC BY 4.0"}
        <div>无坐标的电厂不能落图；装机容量与年份缺失显示 —，不是 0。</div>
      </div>
    </div>
  );
}
