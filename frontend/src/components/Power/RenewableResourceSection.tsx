/**
 * 「能源」面板 · 可再生资源（点位评估）。
 *
 * 输入经纬度后调 `/power/resource`，两个信源**分别取数**：
 *   · NASA POWER：太阳辐照 / 风速 / 风向 / 气温（20 年气候态，来自再分析）。
 *   · Global Solar Atlas：光伏发电量与辐照/倾角/气温/海拔（Solargis 模型推算）。
 * 一方失败只在对应块显示失败原因（读响应里的 `errors`），另一方照常显示；
 * 两者都失败时整体显示不可用说明。**失败绝不渲染成 0 或空值**。
 */

import { useState, type ReactNode } from "react";
import {
  fetchRenewableResource,
  type NasaPowerData, type RenewableResourceResponse, type SolarAtlasData,
} from "../../api/powerEnergy";

const POWER_FIELDS: [string, string][] = [
  ["ALLSKY_SFC_SW_DWN", "水平面总辐照"],
  ["ALLSKY_SFC_SW_DNI", "直接法向辐照"],
  ["ALLSKY_SFC_SW_DIFF", "散射辐照"],
  ["CLRSKY_SFC_SW_DWN", "晴空辐照"],
  ["WS10M", "10 米风速"],
  ["WS50M", "50 米风速"],
  ["WD50M", "50 米风向"],
  ["T2M", "2 米气温"],
];

const SOLAR_FIELDS: [string, string][] = [
  ["PVOUT_csi", "光伏发电量(晶体硅)"],
  ["GHI", "水平面总辐照"],
  ["DNI", "直接法向辐照"],
  ["DIF", "散射辐照"],
  ["GTI_opta", "最佳倾角面辐照"],
  ["OPTA", "最佳倾角"],
  ["TEMP", "年均气温"],
  ["ELE", "海拔"],
];

export default function RenewableResourceSection() {
  const [latStr, setLatStr] = useState("");
  const [lonStr, setLonStr] = useState("");
  const [result, setResult] = useState<RenewableResourceResponse | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const run = () => {
    const lat = Number.parseFloat(latStr);
    const lon = Number.parseFloat(lonStr);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      setFormError("请填写有效的纬度与经度（数字）。");
      return;
    }
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      setFormError("纬度需在 -90..90、经度需在 -180..180 之间。");
      return;
    }
    setFormError(null);
    setLoading(true);
    fetchRenewableResource({ lat, lon })
      .then((d) => setResult(d))
      .catch((e: any) => {
        const body = e?.response?.data;
        setResult({
          lat, lon, power: null, solar_atlas: null, available: false,
          errors: body?.errors ?? {},
          error: body?.error ?? "可再生资源服务不可用",
        });
      })
      .finally(() => setLoading(false));
  };

  return (
    <Section title="可再生资源（点位评估）" note="NASA POWER · Global Solar Atlas">
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <input
          type="number" aria-label="纬度" placeholder="纬度" value={latStr}
          onChange={(e) => setLatStr(e.target.value)}
          style={{
            flex: 1, minWidth: 0, padding: "4px 6px", fontSize: 11,
            background: "var(--bg-2, #10161f)", color: "var(--text-1)", border: "1px solid var(--border-2)",
          }}
        />
        <input
          type="number" aria-label="经度" placeholder="经度" value={lonStr}
          onChange={(e) => setLonStr(e.target.value)}
          style={{
            flex: 1, minWidth: 0, padding: "4px 6px", fontSize: 11,
            background: "var(--bg-2, #10161f)", color: "var(--text-1)", border: "1px solid var(--border-2)",
          }}
        />
        <button
          onClick={run}
          disabled={loading}
          style={{
            flexShrink: 0, padding: "4px 12px", font: "inherit", fontSize: 10.5, cursor: loading ? "default" : "pointer",
            background: "var(--accent-dim)", color: "var(--accent-hi)", border: "1px solid var(--border-2)",
          }}
        >
          {loading ? "查询中…" : "查询"}
        </button>
      </div>

      {formError && <Hint text={formError} />}

      {result && (
        <>
          {!result.available ? (
            <div>
              <Hint text={result.error ?? "NASA POWER 与 Global Solar Atlas 均不可用"} />
              {result.errors.power && <Hint text={`NASA POWER：${result.errors.power}`} />}
              {result.errors.solar_atlas && <Hint text={`Global Solar Atlas：${result.errors.solar_atlas}`} />}
              <Hint text="两个信源都取不到数时不渲染任何数值，避免被读成「该地资源为 0」。" />
            </div>
          ) : (
            <>
              <SourceHeading text="NASA POWER · 20 年气候态（2001–2020）" />
              {result.power ? <NasaBlock data={result.power} /> : (
                <Hint text={`NASA POWER 不可用：${result.errors.power ?? "上游未返回数据"}`} />
              )}

              <SourceHeading text="Global Solar Atlas · Solargis 长期平均" />
              {result.solar_atlas ? <SolarBlock data={result.solar_atlas} /> : (
                <Hint text={`Global Solar Atlas 不可用：${result.errors.solar_atlas ?? "上游未返回数据"}`} />
              )}

              <div style={{ fontSize: 9, lineHeight: 1.55, color: "var(--text-3)", marginTop: 9, paddingTop: 7, borderTop: "1px solid var(--border-2)" }}>
                NASA POWER（MERRA-2 等再分析）与 Global Solar Atlas（Solargis 模型）给出的**都是模型/再分析推算值，不是现场实测**，
                也不代表某一年的具体天气。
              </div>
            </>
          )}
        </>
      )}
    </Section>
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
  return (
    <div style={{
      fontSize: 10, lineHeight: 1.6, color: "var(--text-3)",
      borderLeft: "2px solid var(--border-2)", paddingLeft: 6, margin: "5px 0",
    }}>
      {text}
    </div>
  );
}

function SourceHeading({ text }: { text: string }) {
  return (
    <div style={{
      fontSize: 9.5, fontWeight: 700, color: "var(--text-2)", margin: "10px 0 4px",
      paddingBottom: 2, borderBottom: "1px solid var(--border-2)",
    }}>
      {text}
    </div>
  );
}

function fmt(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return Math.abs(v) >= 1000
    ? Math.round(v).toLocaleString("zh-CN")
    : v.toLocaleString("zh-CN", { maximumFractionDigits: digits });
}

function ValueRow({ label, value, unit }: { label: string; value: number | null | undefined; unit: string | null | undefined }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, padding: "2px 0", borderBottom: "1px solid var(--border-2)" }}>
      <span style={{ color: "var(--text-2)" }}>{label}</span>
      <span style={{ color: "var(--text-1)" }}>
        {value === null || value === undefined ? "—" : fmt(value)}
        {unit && <span style={{ color: "var(--text-3)", marginLeft: 4 }}>{unit}</span>}
      </span>
    </div>
  );
}

function NasaBlock({ data }: { data: NasaPowerData }) {
  const sources = (data.sources ?? []).join(" · ");
  return (
    <div>
      {POWER_FIELDS.map(([key, fallbackLabel]) => (
        <ValueRow
          key={key}
          label={data.labels?.[key] ?? fallbackLabel}
          value={data.annual?.[key]}
          unit={data.units?.[key]}
        />
      ))}
      {data.elevation_m !== null && data.elevation_m !== undefined && (
        <ValueRow label="站点海拔" value={data.elevation_m} unit="m" />
      )}
      {/* 原样显示后端口径说明 */}
      {data.note && <Hint text={data.note} />}
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>
        气候态时段：{data.period ?? "—"}{sources ? ` · 来源：${sources}` : ""}
      </div>
    </div>
  );
}

function SolarBlock({ data }: { data: SolarAtlasData }) {
  const pv = data.layers?.["PVOUT_csi"];
  const sourceText = (pv?.sources ?? []).length > 0
    ? (pv?.sources as string[]).join(" · ")
    : (pv?.version ?? "");
  return (
    <div>
      {SOLAR_FIELDS.map(([key, fallbackLabel]) => (
        <ValueRow
          key={key}
          label={data.labels?.[key] ?? fallbackLabel}
          value={data.annual?.[key]}
          unit={data.layers?.[key]?.unit}
        />
      ))}
      {/* 原样显示后端口径说明 */}
      {data.note && <Hint text={data.note} />}
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>
        {pv?.period ? `有效期：${pv.period}` : ""}
        {pv?.updated ? ` · 更新：${pv.updated}` : ""}
        {sourceText ? ` · 来源：${sourceText}` : ""}
      </div>
    </div>
  );
}
