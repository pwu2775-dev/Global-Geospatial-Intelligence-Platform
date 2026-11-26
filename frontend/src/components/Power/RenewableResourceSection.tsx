/**
 * 「能源」面板 · 可再生资源（点位评估）。
 *
 * 输入经纬度后调 `/power/resource`，两个信源**分别取数**：
 *   · NASA POWER：太阳辐照 / 风速 / 风向 / 气温（20 年气候态，来自再分析）。
 *   · Global Solar Atlas：光伏发电量与辐照/倾角/气温/海拔（Solargis 模型推算）。
 * 一方失败只在对应块显示失败原因（读响应里的 `errors`），另一方照常显示；
 * 两者都失败时整体显示不可用说明。**失败绝不渲染成 0 或空值**。
 *
 * 界面文案走 powerSectionsUi 三语目录（渲染期 useCatalog）；字段名优先用后端
 * 返回的 label（数据），缺省才用目录里的标准译名；数字与单位随语言走 Intl。
 */

import { useState, type ReactNode } from "react";
import { useLanguage, localeTag, type Language } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import {
  NASA_POWER_FIELD_IDS, RENEWABLE_RESOURCE_SECTION_UI, SOLAR_ATLAS_FIELD_IDS,
} from "../../i18n/catalogs/powerSectionsUi";
import {
  fetchRenewableResource,
  type NasaPowerData, type RenewableResourceResponse, type SolarAtlasData,
} from "../../api/powerEnergy";

/** 缺值占位：语言无关，绝不渲染成 0。 */
const DASH = "—";

/** 表单校验失败时只记目录键，显示文案在渲染期取，切换语言即时跟随。 */
type FormErrorKey = "invalidLatLon" | "latLonRange";

export default function RenewableResourceSection() {
  const tx = useCatalog(RENEWABLE_RESOURCE_SECTION_UI, "renewableResourceSection");
  const [latStr, setLatStr] = useState("");
  const [lonStr, setLonStr] = useState("");
  const [result, setResult] = useState<RenewableResourceResponse | null>(null);
  const [formError, setFormError] = useState<FormErrorKey | null>(null);
  const [loading, setLoading] = useState(false);

  const run = () => {
    const lat = Number.parseFloat(latStr);
    const lon = Number.parseFloat(lonStr);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      setFormError("invalidLatLon");
      return;
    }
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      setFormError("latLonRange");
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
          error: body?.error,
        });
      })
      .finally(() => setLoading(false));
  };

  return (
    <Section title={tx("sectionTitle")} note={tx("sectionNote")}>
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <input
          type="number" aria-label={tx("latitude")} placeholder={tx("latitude")} value={latStr}
          onChange={(e) => setLatStr(e.target.value)}
          style={{
            flex: 1, minWidth: 0, padding: "4px 6px", fontSize: 11,
            background: "var(--bg-2, #10161f)", color: "var(--text-1)", border: "1px solid var(--border-2)",
          }}
        />
        <input
          type="number" aria-label={tx("longitude")} placeholder={tx("longitude")} value={lonStr}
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
          {loading ? tx("querying") : tx("query")}
        </button>
      </div>

      {formError && <Hint text={tx(formError)} />}

      {result && (
        <>
          {!result.available ? (
            <div>
              <Hint text={result.error ?? tx("bothSourcesUnavailable")} />
              {result.errors.power && <Hint text={tx("powerError", { error: result.errors.power })} />}
              {result.errors.solar_atlas && <Hint text={tx("solarAtlasError", { error: result.errors.solar_atlas })} />}
              <Hint text={tx("noNumbersPolicy")} />
            </div>
          ) : (
            <>
              <SourceHeading text={tx("nasaHeading")} />
              {result.power ? <NasaBlock data={result.power} /> : (
                <Hint text={tx("nasaUnavailable", { error: result.errors.power ?? tx("upstreamNoData") })} />
              )}

              <SourceHeading text={tx("solarHeading")} />
              {result.solar_atlas ? <SolarBlock data={result.solar_atlas} /> : (
                <Hint text={tx("solarUnavailable", { error: result.errors.solar_atlas ?? tx("upstreamNoData") })} />
              )}

              <div style={{ fontSize: 9, lineHeight: 1.55, color: "var(--text-3)", marginTop: 9, paddingTop: 7, borderTop: "1px solid var(--border-2)" }}>
                {tx("modelValueFootnote")}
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

/** 数值：千位分组与小数位随语言（Intl），缺值给 —。 */
function fmt(v: number | null | undefined, lang: Language, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return DASH;
  return Math.abs(v) >= 1000
    ? Math.round(v).toLocaleString(localeTag(lang))
    : v.toLocaleString(localeTag(lang), { maximumFractionDigits: digits });
}

function ValueRow({ label, value, unit }: { label: string; value: number | null | undefined; unit: string | null | undefined }) {
  const lang = useLanguage();
  return (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, padding: "2px 0", borderBottom: "1px solid var(--border-2)" }}>
      <span style={{ color: "var(--text-2)" }}>{label}</span>
      <span style={{ color: "var(--text-1)" }}>
        {value === null || value === undefined ? DASH : fmt(value, lang)}
        {unit && <span style={{ color: "var(--text-3)", marginLeft: 4 }}>{unit}</span>}
      </span>
    </div>
  );
}

function NasaBlock({ data }: { data: NasaPowerData }) {
  const tx = useCatalog(RENEWABLE_RESOURCE_SECTION_UI, "renewableResourceSection");
  const sources = (data.sources ?? []).join(" · ");
  return (
    <div>
      {NASA_POWER_FIELD_IDS.map((key) => (
        <ValueRow
          key={key}
          label={data.labels?.[key] ?? tx(`nasaField_${key}`)}
          value={data.annual?.[key]}
          unit={data.units?.[key]}
        />
      ))}
      {data.elevation_m !== null && data.elevation_m !== undefined && (
        <ValueRow label={tx("siteElevation")} value={data.elevation_m} unit="m" />
      )}
      {/* 原样显示后端口径说明 */}
      {data.note && <Hint text={data.note} />}
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>
        {tx("climatePeriod", { period: data.period ?? DASH })}
        {sources ? ` · ${tx("sourceTag", { sources })}` : ""}
      </div>
    </div>
  );
}

function SolarBlock({ data }: { data: SolarAtlasData }) {
  const tx = useCatalog(RENEWABLE_RESOURCE_SECTION_UI, "renewableResourceSection");
  const pv = data.layers?.["PVOUT_csi"];
  const sourceText = (pv?.sources ?? []).length > 0
    ? (pv?.sources as string[]).join(" · ")
    : (pv?.version ?? "");
  return (
    <div>
      {SOLAR_ATLAS_FIELD_IDS.map((key) => (
        <ValueRow
          key={key}
          label={data.labels?.[key] ?? tx(`solarField_${key}`)}
          value={data.annual?.[key]}
          unit={data.layers?.[key]?.unit}
        />
      ))}
      {/* 原样显示后端口径说明 */}
      {data.note && <Hint text={data.note} />}
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 3 }}>
        {pv?.period ? tx("validPeriod", { period: pv.period }) : ""}
        {pv?.updated ? ` · ${tx("updated", { updated: pv.updated })}` : ""}
        {sourceText ? ` · ${tx("sourceTag", { sources: sourceText })}` : ""}
      </div>
    </div>
  );
}


