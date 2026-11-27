/**
 * 「生物」板块概览首屏（BioTabs 的默认第一个子页）。
 *
 * 这是「开门见山」的仪表盘式首屏，对齐气候面板「概览」页、经济面板首屏的做法：
 * 先让用户看到板块能做什么与全局概貌，而不是一个空搜索框等输入。
 *
 * 首屏结构（自上而下）：
 *   1. 全局统计 KPI 卡（GBIF 观测/数据集、OBIS 海洋记录、iNat 观察/物种数）+ 类群分布柱状图；
 *   2. 三个数据源入口卡（GBIF 分类 / OBIS 海洋 / iNaturalist 公民科学），点击切到对应子页；
 *   3. 热门分类快捷入口（复用 bioStore.BIO_TAXON_PRESETS）；
 *   4. 地图联动引导：GBIF 观测密度图层开关 + 右键「附近物种」提示。
 *
 * 诚实口径（页头原样告知）：
 *   三个数据源均为**开放观测/分类聚合库**，覆盖有地理/机构偏差，不代表某物种完整分布，
 *   也不代表「某地没有该物种」；分类来自各自 backbone，非官方权威名录。
 *   全局计数反映采样投入，**不等于物种总数或真实生物多样性**；KPI 缺失显示 `—` 不写 0。
 */

import { useEffect, useMemo, useState } from "react";
import { Leaf, MapPinned, Waves, Users } from "lucide-react";
import { type BioSubTab } from "./BioTabs";
import { fetchBioStats, type BioStatsResponse } from "../../api/bio";
import { BIO_TAXON_PRESETS, bioTaxonName, useBioStore } from "../../store/bioStore";
import { useMapStore } from "../../store/mapStore";
import { fill, textOf, useCatalog } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { localeTag, useLanguage, type Language } from "../../i18n";
import { P6C_MISC } from "../../i18n/catalogs/p6cMisc";
import { localizeBioStats } from "../../i18n/catalogs/p7Bio";

const DENSITY_LAYER_ID = "bio-gbif-density";

const SOURCES: { id: BioSubTab; icon: typeof Leaf; title: string; desc: string; hint: string }[] = [
  {
    id: "gbif",
    icon: Leaf,
    title: "bioSourceGbifTitle",
    desc: "bioSourceGbifDesc",
    hint: "bioSourceGbifHint",
  },
  {
    id: "obis",
    icon: Waves,
    title: "bioSourceObisTitle",
    desc: "bioSourceObisDesc",
    hint: "bioSourceObisHint",
  },
  {
    id: "inat",
    icon: Users,
    title: "bioSourceInatTitle",
    desc: "bioSourceInatDesc",
    hint: "bioSourceInatHint",
  },
];

/** 大数按中文习惯缩写（万亿/亿/万）；缺失/失败 → `—`。 */
function bigNumber(id: string, value: number, lang: Language): string {
  const raw = textOf(lang, P6C_MISC[id], "p6cMisc", id);
  return fill(raw, { value: value.toFixed(2) });
}

function fmtBig(v: number | null | undefined, lang: Language): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  if (a >= 1e12) return bigNumber("bioBigTrillion", v / 1e12, lang);
  if (a >= 1e8) return bigNumber("bioBigHundredMillion", v / 1e8, lang);
  if (a >= 1e4) return bigNumber("bioBigTenThousand", v / 1e4, lang);
  return v.toLocaleString(localeTag(lang));
}

const MAX_TAXA = 10;

export default function BioOverview({ onOpenTab }: { onOpenTab: (tab: BioSubTab) => void }) {
  const tx = useCatalog(P6C_MISC, "p6cMisc");
  const lang = useLanguage();
  const densityActive = useMapStore((s) => s.activeLayerIds.has(DENSITY_LAYER_ID));
  const toggleLayer = useMapStore((s) => s.toggleLayer);

  const [stats, setStats] = useState<BioStatsResponse | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const localizedStats = useMemo(() => stats ? localizeBioStats(stats, lang) : null, [stats, lang]);

  useEffect(() => {
    let alive = true;
    fetchBioStats()
      .then((d) => { if (alive) { if (d.error) { setStats(null); setStatsError(d.error); } else setStats(d); } })
      .catch(() => { if (alive) { setStats(null); setStatsError(textOf(currentLanguage(), P6C_MISC.bioStatsUnavailable, "p6cMisc", "bioStatsUnavailable")); } });
    return () => { alive = false; };
  }, []);

  const openPreset = (key: number, label: string) => {
    useBioStore.getState().setPendingSelection({ key, label });
    onOpenTab("gbif");
  };

  const countCards = localizedStats?.counts
    ? (Object.values(localizedStats.counts) as { value: number | null; status: string; label: string; unit: string }[])
    : [];
  const taxa = (localizedStats?.taxa ?? []).slice(0, MAX_TAXA);
  const taxaMax = taxa.reduce((m, t) => Math.max(m, t.observations ?? 0), 0);

  return (
    <div style={{ color: "var(--text-1)" }}>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Leaf size={12} strokeWidth={1.8} />{tx("bioOverviewTitle")}
      </div>
      <div style={{ fontSize: 9.5, lineHeight: 1.65, color: "var(--text-3)", marginTop: 4 }}>
        {tx("bioDisclaimer")}
      </div>

      {/* ── 全局统计 KPI ─────────────────────────────────────────────── */}
      <div className="section-label" style={{ marginTop: 12 }}>{tx("bioGlobalStats")}</div>
      {statsError && (
        <div role="alert" style={{ fontSize: 10, color: "var(--critical)", marginTop: 4 }}>{statsError}</div>
      )}
      {!stats && !statsError && (
        <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 4 }}>{tx("bioLoadingStats")}</div>
      )}
      {localizedStats && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(96px, 1fr))", gap: 5, marginTop: 5 }}>
            {countCards.map((c) => (
              <div key={c.label} style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "6px 7px" }}>
                <div style={{ fontSize: 11, fontFamily: "var(--font-mono)", fontWeight: 700, color: c.status === "failed" ? "var(--text-3)" : "var(--accent-hi)", lineHeight: 1.2 }}>
                  {c.status === "failed" ? "—" : fmtBig(c.value, lang)}
                </div>
                <div style={{ fontSize: 8, color: "var(--text-3)", marginTop: 2, lineHeight: 1.4 }}>
                  {c.label}
                  {c.status === "failed" ? tx("bioSourceUnavailable") : c.unit ? ` · ${c.unit}` : ""}
                </div>
              </div>
            ))}
          </div>

          {/* 类群分布柱状图（iNat 13 大类群，观测数降序） */}
          <div style={{ fontSize: 8.5, color: "var(--text-3)", margin: "7px 0 3px" }}>
            {tx("bioTaxaTitle", { n: MAX_TAXA })}
          </div>
          {taxa.length === 0 ? (
            <div style={{ fontSize: 9.5, color: "var(--text-3)" }}>{tx("bioTaxaUnavailable")}</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              {taxa.map((t) => {
                const v = t.observations ?? 0;
                const pct = taxaMax > 0 ? Math.max(2, Math.round((v / taxaMax) * 100)) : 2;
                return (
                  <div key={t.name ?? "unknown"} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 9 }}>
                    <span style={{
                      width: 52, flexShrink: 0, color: "var(--text-2)",
                      overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                    }}>{t.name ?? "—"}</span>
                    <span style={{ flex: 1, minWidth: 40, background: "var(--bg-1)", border: "1px solid var(--border-2)" }}>
                      <span style={{ display: "block", width: `${pct}%`, background: "var(--accent-dim)", height: 7 }} />
                    </span>
                    <span style={{ width: 60, textAlign: "right", color: "var(--text-3)", fontFamily: "var(--font-mono)", fontSize: 8.5 }}>
                      {t.observations === null ? "—" : fmtBig(t.observations, lang)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ── 数据源入口卡 ─────────────────────────────────────────────── */}
      <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
        {SOURCES.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onOpenTab(s.id)}
            style={{
              display: "flex", alignItems: "center", gap: 9, textAlign: "left", font: "inherit",
              padding: "8px 9px", cursor: "pointer", border: "1px solid var(--border-2)",
              background: "var(--bg-2)", color: "var(--text-1)",
            }}
          >
            <s.icon size={16} strokeWidth={1.6} style={{ color: "var(--accent-hi)", flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700 }}>{tx(s.title)}</div>
              <div style={{ fontSize: 9.5, color: "var(--text-2)", marginTop: 1 }}>{tx(s.desc)}</div>
              <div style={{ fontSize: 8.5, color: "var(--text-3)", marginTop: 1 }}>{tx(s.hint)}</div>
            </div>
            <span style={{ flexShrink: 0, fontSize: 9.5, color: "var(--text-3)" }}>{tx("bioEnter")}</span>
          </button>
        ))}
      </div>

      {/* ── 热门分类快捷入口 ─────────────────────────────────────────── */}
      <div className="section-label" style={{ marginTop: 14 }}>{tx("bioPresetsTitle")}</div>
      <div style={{ fontSize: 8.5, color: "var(--text-3)", marginBottom: 4, lineHeight: 1.5 }}>
        {tx("bioPresetsHint")}
      </div>
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        {BIO_TAXON_PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            title={tx("bioPresetTitleTpl", { key: p.key, scientific: p.scientific })}
            onClick={() => openPreset(p.key, p.scientific)}
            style={{
              font: "inherit", fontSize: 9.5, padding: "3px 8px", cursor: "pointer",
              border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)",
            }}
          >
            {bioTaxonName(p, currentLanguage())}
          </button>
        ))}
      </div>

      {/* ── 地图联动引导 ─────────────────────────────────────────────── */}
      <div className="section-label" style={{ marginTop: 14 }}>{tx("bioMapSync")}</div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "7px 0" }}>
        <div>
          <div style={{ fontSize: 11, color: "var(--text-1)" }}>{tx("bioDensityLayer")}</div>
          <div style={{ fontSize: 8.5, color: "var(--text-3)", marginTop: 1 }}>
            {tx("bioDensityHint")}
          </div>
        </div>
        <div className="toggle-switch" style={{ flexShrink: 0 }}>
          <input
            type="checkbox"
            checked={densityActive}
            onChange={() => toggleLayer(DENSITY_LAYER_ID)}
            aria-label={tx("bioDensityToggleAria")}
          />
          <span className="toggle-slider" />
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 5, padding: "7px 0", fontSize: 9.5, color: "var(--text-2)", lineHeight: 1.6 }}>
        <MapPinned size={13} strokeWidth={1.6} style={{ color: "var(--accent-hi)", flexShrink: 0, marginTop: 1 }} />
        <span>
          {tx("bioMapHintPrefix")}
          <b>{tx("bioMapHintBold")}</b>
          {tx("bioMapHintSuffix")}
        </span>
      </div>
    </div>
  );
}