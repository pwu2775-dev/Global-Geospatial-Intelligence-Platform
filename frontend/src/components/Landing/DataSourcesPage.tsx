/**
 * 「数据源与覆盖」子页面——登录页「数据源与覆盖」按钮此前只是 `scrollIntoView` 到
 * 登录页自己底部那条数据源页脚，而登录页在绝大多数视口高度下本来就不产生滚动
 * （`.ggipl-page` 固定 calc(100 * var(--zvh))），点击等于什么都没发生。这里做成一个真正独立的
 * 子页面（复用 `useUIStore` 的顶层 view 状态机，和登录页/地图页同一套切换方式），
 * 正常滚动、按领域分类列出本项目实际接入的全部公开数据源及其覆盖范围/授权说明——
 * 内容全部整理自 README「数据源」「功能特性」两节已核实过的表述，不新编来源或
 * 夸大覆盖范围。
 *
 * 视觉语言沿用登录页：近黑背景、等宽字体 HUD、白/磷光绿强调色、线框 SVG 图标。
 */

import { useState } from "react";
import { useUIStore } from "../../store/uiStore";
import { ICON } from "./LandingPage";
import { useI18n } from "../../i18n";
import { textOf } from "../../i18n/catalog";
import { DATA_SOURCES } from "../../i18n/catalogs/dataSources";
import { LanguageSelect } from "../common/LanguageSwitcher";

// 补充登录页 ICON 字典里没有的几个领域图标，风格保持一致：24×24、line-art、无填充。
const EXTRA_ICON: Record<string, string> = {
  basemap: "M12 2 L22 7 L12 12 L2 7 Z M2 12 L12 17 L22 12 M2 17 L12 22 L22 17",
  aviation: "M22 2 L11 13 M22 2 L15 22 L11 13 L2 9 Z",
  maritime: "M4 18 L20 18 L18 22 H6 Z M6 18 V9 H18 V18 M9 9 V4 H15 V9 M12 2 V4",
  power: "M13 2 L4 14 H11 L9 22 L20 9 H13 Z",
  space: "M12 12 m-2.3 0 a2.3 2.3 0 1 0 4.6 0 a2.3 2.3 0 1 0 -4.6 0 M2 12 a10 4.2 0 1 0 20 0 a10 4.2 0 1 0 -20 0 M17 6 L20 3 M4 21 L7 18",
  camera: "M4 8 H8 L10 5 H14 L16 8 H20 V19 H4 Z M12 15 m-3.4 0 a3.4 3.4 0 1 0 6.8 0 a3.4 3.4 0 1 0 -6.8 0",
  admin: "M12 2 C7.6 2 4.5 5.4 4.5 9.4 C4.5 15 12 22 12 22 C12 22 19.5 15 19.5 9.4 C19.5 5.4 16.4 2 12 2 Z M12 9.4 m-2.6 0 a2.6 2.6 0 1 0 5.2 0 a2.6 2.6 0 1 0 -5.2 0",
  climate: "M10.5 3 V13.6 a3.6 3.6 0 1 0 4 0 V3 a2 2 0 0 0 -4 0 Z M12.5 6.5 V13.6",
};

/**
 * 说明文字里的 `**强调**` 渲染成真正的粗体。
 * 这些说明本来就是纯文本长句，之前把星号原样打出来既难扫读又显得杂乱。
 */
function NoteText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, i) =>
        part.length > 4 && part.startsWith("**") && part.endsWith("**")
          ? <strong key={i} style={{ fontWeight: 600, color: "var(--text-1)" }}>{part.slice(2, -2)}</strong>
          : <span key={i}>{part}</span>,
      )}
    </>
  );
}


interface SourceCategory { icon: string; titleKey: string; items: readonly string[] }

const CATEGORIES: SourceCategory[] = [
  {
    icon: "basemap", titleKey: "basemap",
    items: [
      "basemap.carto",
      "basemap.protomaps",
      "basemap.mapterhorn",
      "basemap.awsTerrain",
      "basemap.osmFlow",
      "basemap.esriCanvas",
      "basemap.naturalEarthIi",
      "basemap.egm96",
      "basemap.hyg",
      "basemap.liveClouds",
      "basemap.sentinel2",
      "basemap.gibsTruecolor",
      "basemap.maptiler",
      "basemap.bing",
      "basemap.wayback",
      "basemap.ohm",
      "basemap.tianditu",
      "basemap.sentinel2Cloudless",
      "basemap.marineRegions",
    ],
  },
  {
    icon: "aviation", titleKey: "aviation",
    items: [
      "aviation.opensky",
      "aviation.awc",
      "aviation.wikidata",
      "aviation.adsbdb",
      "aviation.eurocontrol",
      "aviation.liveatc",
      "aviation.eurostat",
      "aviation.vatsim",
      "aviation.faaCifp",
      "aviation.ourairports",
    ],
  },
  {
    icon: "maritime", titleKey: "maritime",
    items: [
      "maritime.aisstream",
      "maritime.digitrafficAis",
      "maritime.portwatch",
      "maritime.locode",
      "maritime.eurostat",
      "maritime.unctad",
    ],
  },
  {
    icon: "track", titleKey: "road",
    items: [
      "road.ovapi",
      "road.digitraffic",
      "road.citybikes",
      "road.tomtom",
      "road.transitland",
      "road.osrm",
      "road.osm3d",
    ],
  },
  {
    icon: "weather", titleKey: "weather",
    items: [
      "weather.openMeteo",
      "weather.metNorway",
      "weather.openWeather",
      "weather.qweather",
      "weather.coops",
      "weather.ndbc",
      "weather.argo",
      "weather.gbif",
      "weather.obis",
      "weather.inaturalist",
      "weather.worms",
      "weather.bioOverview",
      "weather.nwis",
      "weather.openaq",
      "weather.gibsSeaIce",
      "weather.landMask",
      "weather.gibsGeo",
      "weather.hurricanes",
      "weather.ibtracs",
    ],
  },
  {
    icon: "climate", titleKey: "climate",
    items: [
      "climate.gml",
      "climate.gistemp",
      "climate.reanalyzer",
      "climate.nsidc",
      "climate.owid",
    ],
  },
  {
    icon: "power", titleKey: "power",
    items: [
      "power.openinframap",
      "power.eia",
      "power.owid",
      "power.worldbank",
      "power.nasaPower",
      "power.solarAtlas",
      "power.wri",
      "power.carbonIntensity",
      "power.electricityMaps",
      "power.entsoe",
    ],
  },
  {
    icon: "osint", titleKey: "osint",
    items: [
      "osint.firms",
      "osint.usgs",
      "osint.smithsonian",
      "osint.gdelt",
      "osint.rss",
      "news.catalog",
      "osint.rainviewer",
      "osint.blitzortung",
      "osint.abusech",
      "osint.ooni",
      "osint.mapillary",
      "osint.plateau",
      "osint.osm2world",
      "osint.threedmr",
      "osint.earthSearch",
      "osint.inpe",
      "osint.vantor",
    ],
  },
  {
    icon: "camera", titleKey: "camera",
    items: [
      "camera.traffic",
      "camera.live",
    ],
  },
  {
    icon: "economy", titleKey: "economy",
    items: [
      "economy.fiscaldata",
      "economy.worldbank",
      "economy.undp",
      "economy.comtrade",
      "economy.fred",
      "economy.frankfurter",
    ],
  },
  {
    icon: "recon", titleKey: "recon",
    items: [
      "recon.nvd",
      "recon.kev",
      "recon.abusech",
      "recon.block",
      "recon.sanctions",
    ],
  },
  {
    icon: "conflict", titleKey: "conflict",
    items: [
      "conflict.acled",
      "conflict.ucdp",
      "conflict.reliefweb",
      "conflict.who",
      "conflict.deepstate",
      "conflict.taiwanMnd",
    ],
  },
  {
    icon: "space", titleKey: "space",
    items: [
      "space.celestrak",
      "space.ll2",
      "space.mcval",
      "space.wiki",
      "space.swpc",
      "space.donki",
      "space.gravity",
      "space.blackMarble",
      "space.de440",
      "space.horizons",
      "space.norad",
      "space.cneos",
      "space.treks",
      "space.sbdb",
      "space.eyes",
      "space.nasa3d",
      "space.usgsAstro",
      "space.celestial",
      "space.macrostrat",
    ],
  },
  {
    icon: "sim", titleKey: "sim",
    items: [
      "sim.hazards",
    ],
  },
  {
    icon: "broadcast", titleKey: "broadcast",
    items: [
      "broadcast.radioBrowser",
      "broadcast.iptv",
      "broadcast.kiwisdr",
      "broadcast.shoutcast",
    ],
  },
  {
    icon: "admin", titleKey: "admin",
    items: [
      "admin.naturalEarth",
      "admin.gadm",
      "admin.worldpop",
      "admin.ghsl",
      "admin.census",
      "admin.macrostrat",
      "admin.nominatim",
      "admin.photon",
      "admin.opencage",
      "admin.geonames",
      "admin.mledoze",
    ],
  },
];

/**
 * 页首正文右侧的留白处（此前完全空着）放大号品牌标——直接用项目现成的官方图标
 * 矢量源（`public/ggip-favicon.svg`，与 `output/ggip-icon-v4/ggip-scan-orbit.svg`
 * 字节一致：几何 G + 倾斜地球 + 绿色扫描光束 + 卫星轨道，深色八边形倒角面板），
 * 不再另画一版装饰图形——favicon/首页角标已经用的就是这一份，同一形象反复出现
 * 才成立"品牌标"，不是随手加一个好看的图案。
 */
function GgipMark() {
  return (
    <img className="ggipsrc-mark" src="/ggip-favicon.svg" alt="" aria-hidden
      width={512} height={512} />
  );
}

export default function DataSourcesPage() {
  const setView = useUIStore((s) => s.setView);
  const { t, language } = useI18n();
  // 说明文字是高度主因：默认只列信源名称，需要时再展开覆盖/授权/限制说明
  const [showNotes, setShowNotes] = useState(false);
  const [openNotes, setOpenNotes] = useState<Record<string, boolean>>({});
  const isOpen = (id: string) => !!openNotes[id];
  const toggleNote = (id: string) => setOpenNotes((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <div style={{ position: "fixed", inset: 0, overflowY: "auto", background: "var(--bg)", color: "var(--text)", fontFamily: "var(--font-body)" }}>
      <style>{SOURCES_CSS}</style>
      <div className="ggipsrc-page">
        <header className="ggipsrc-hud">
          <button type="button" className="ggipsrc-back" onClick={() => setView("landing")}>
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M10 3 L5 8 L10 13" /></svg>
            {t("sources.backHome")}
          </button>
          <span className="ggipsrc-hud-t">GGIP <b>//</b> {t("sources.title")}</span>
          <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <LanguageSelect style={{ color: "var(--text-dim)", borderColor: "var(--border-strong)", fontSize: 9 }} />
            <button type="button" className="ggipsrc-enter" onClick={() => setView("map")}>{t("sources.enterMap")}</button>
          </span>
        </header>

        <main className="ggipsrc-main">
          <div className="ggipsrc-hero">
            <div className="ggipsrc-hero-text">
              <div className="ggipsrc-eyebrow">{t("sources.eyebrow")}</div>
              <h1 className="ggipsrc-h1">{t("sources.title")}</h1>
              <p className="ggipsrc-lede">{t("sources.lede")}</p>
              <button
                className="ggipsrc-toggle"
                onClick={() => setShowNotes((v) => !v)}
                aria-pressed={showNotes}
              >
                {showNotes ? t("sources.hideNotes") : t("sources.showNotes")}
              </button>
            </div>
            <GgipMark />
          </div>

          <div className="ggipsrc-grid">
            {CATEGORIES.map((cat) => (
              <div key={cat.icon} className={`ggipsrc-cell${cat.icon === "basemap" ? " ggipsrc-wide" : ""}`}>
                <section className="ggipsrc-cat">
                  <div className="ggipsrc-cat-head">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent-cyan)" strokeWidth="1.5" aria-hidden>
                      <path d={ICON[cat.icon] ?? EXTRA_ICON[cat.icon]} />
                    </svg>
                    <h2>{t(`sources.categories.${cat.titleKey}` as "sources.categories.basemap")}</h2>
                  </div>
                  <ul className="ggipsrc-list">
                    {cat.items.map((id) => {
                      const copy = DATA_SOURCES[id];
                      const name = textOf(language, copy?.name, "dataSources", `${id}.name`);
                      const note = textOf(language, copy?.note, "dataSources", `${id}.note`);
                      if (!showNotes) {
                        return (
                          <li key={id}>
                            <span className="ggipsrc-name">{name}</span>
                          </li>
                        );
                      }
                      const long = note.length > 46;
                      const open = isOpen(id);
                      return (
                        <li key={id}>
                          <span className="ggipsrc-name">{name}</span>
                          <span
                            className={`ggipsrc-note${long && !open ? " is-clamped" : ""}`}
                            title={long ? note.replace(/\*\*/g, "") : undefined}
                            role={long ? "button" : undefined}
                            tabIndex={long ? 0 : undefined}
                            aria-expanded={long ? open : undefined}
                            onClick={long ? () => toggleNote(id) : undefined}
                            onKeyDown={long ? (e) => {
                              if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleNote(id); }
                            } : undefined}
                            style={long ? { cursor: "pointer" } : undefined}
                          >
                            <NoteText text={note} />
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              </div>
            ))}
          </div>

          <div className="ggipsrc-footnote">
            <p>{t("sources.footnote")}</p>
            <div className="ggipsrc-actions">
              <button className="ggipsrc-cta" onClick={() => setView("map")}>
                {t("sources.enterMap")}
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 8 H12 M8 4 L12 8 L8 12" /></svg>
              </button>
              <button className="ggipsrc-cta ggipsrc-cta-g" onClick={() => setView("landing")}>{t("sources.backHome")}</button>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

const SOURCES_CSS = `
.ggipsrc-page { min-height: calc(100 * var(--zvh)); display: flex; flex-direction: column; }

.ggipsrc-hud {
  position: sticky; top: 0; z-index: 8;
  display: flex; justify-content: space-between; align-items: center; gap: 16px;
  padding: 10px clamp(20px, calc(4 * var(--zvw)), 80px);
  border-bottom: 1px solid var(--border);
  background: rgba(10,10,10,.9); backdrop-filter: blur(8px);
  font-family: var(--font-mono); font-size: 10px;
  letter-spacing: 0.1em; color: var(--text-dim);
}
.ggipsrc-hud-t { color: var(--text-dim); }
.ggipsrc-hud-t b { font-weight: 400; color: var(--text-secondary); }
.ggipsrc-back, .ggipsrc-enter {
  -webkit-appearance: none; appearance: none; font: inherit;
  display: inline-flex; align-items: center; gap: 6px; cursor: pointer;
  background: none; border: 1px solid var(--border-strong); color: var(--text-secondary);
  padding: 5px 10px; letter-spacing: 0.06em; transition: border-color .15s, color .15s;
}
.ggipsrc-back:hover, .ggipsrc-enter:hover { border-color: var(--live); color: var(--live); }
.ggipsrc-enter { color: var(--live); border-color: var(--live); }

.ggipsrc-main { flex: 1; padding: clamp(24px, calc(5 * var(--zvh)), 56px) clamp(20px, calc(4 * var(--zvw)), 80px) 60px; }

.ggipsrc-hero {
  display: flex; align-items: center; justify-content: space-between; gap: clamp(24px, calc(5 * var(--zvw)), 64px);
  margin-bottom: clamp(28px, calc(5 * var(--zvh)), 48px);
}
.ggipsrc-hero-text { max-width: 640px; flex: 1 1 480px; }
.ggipsrc-eyebrow {
  font-family: var(--font-mono); font-size: 10px; letter-spacing: 0.4em;
  color: var(--accent-cyan); display: flex; align-items: center; gap: 12px; margin-bottom: 14px;
}
.ggipsrc-eyebrow::before { content: ""; width: 26px; height: 1px; background: var(--accent-cyan); opacity: .7; }
.ggipsrc-h1 { margin: 0; font-size: clamp(26px, calc(4 * var(--zvw)), 40px); font-weight: 800; letter-spacing: -0.01em; }
.ggipsrc-lede { margin-top: 14px; font-size: 13px; line-height: 1.85; color: var(--text-secondary); }

.ggipsrc-mark {
  flex: 0 0 auto; width: clamp(140px, calc(16 * var(--zvw)), 220px); height: auto;
  filter: drop-shadow(0 0 28px rgba(64,245,138,0.16));
}

.ggipsrc-grid {
  display: grid; gap: 1px; grid-auto-flow: dense;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  background: var(--border-subtle);
  border: 1px solid var(--border-subtle);
}
.ggipsrc-cell { background: var(--bg); }
.ggipsrc-cat { padding: 16px 18px 18px; }
/* 底图与影像条目最多，单列会把整页撑得很高：占横向两格，列表分两列排 */
.ggipsrc-wide { grid-column: span 2; }
.ggipsrc-wide .ggipsrc-list { display: block; column-count: 2; column-gap: 28px; }
.ggipsrc-wide .ggipsrc-list li { break-inside: avoid; margin-bottom: 9px; }
.ggipsrc-cat-head { display: flex; align-items: center; gap: 9px; margin-bottom: 10px; }
.ggipsrc-cat-head h2 { margin: 0; font-size: 13.5px; font-weight: 700; color: var(--text); }
.ggipsrc-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 9px; }
.ggipsrc-list li { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ggipsrc-name { font-size: 11.5px; font-weight: 600; color: var(--text-secondary); overflow-wrap: anywhere; }
.ggipsrc-note { font-size: 10.5px; line-height: 1.55; color: var(--text-dim); overflow-wrap: anywhere; }
/* 长说明默认收两行：点条目或「展开全部说明」看完整口径，避免整页被文字撑长 */
.ggipsrc-note.is-clamped { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.ggipsrc-toggle {
  -webkit-appearance: none; appearance: none; font: inherit; cursor: pointer;
  margin-top: 12px; padding: 5px 12px; font-size: 11px; letter-spacing: .06em;
  background: none; border: 1px solid var(--border-strong); color: var(--text-secondary);
  transition: border-color .15s, color .15s;
}
.ggipsrc-toggle:hover { border-color: var(--live); color: var(--live); }

.ggipsrc-footnote { max-width: 760px; margin-top: clamp(28px, calc(5 * var(--zvh)), 48px); }
.ggipsrc-footnote p { font-size: 11px; line-height: 1.8; color: var(--text-muted); }
.ggipsrc-actions { display: flex; gap: 10px; margin-top: 20px; }
.ggipsrc-cta {
  font-family: var(--font-body); font-size: 13px; font-weight: 700; letter-spacing: .05em;
  padding: 10px 22px; cursor: pointer;
  border: 1px solid var(--live); background: var(--live); color: #0a0a0a;
  display: inline-flex; align-items: center; gap: 8px;
  transition: box-shadow .18s, transform .18s;
}
.ggipsrc-cta:hover { box-shadow: 0 0 0 1px var(--live), 0 0 20px rgba(68,255,136,.28); transform: translateY(-1px); }
.ggipsrc-cta-g { border-color: var(--border-strong); background: none; color: var(--text-secondary); font-weight: 500; }
.ggipsrc-cta-g:hover { border-color: var(--text-dim); color: var(--text); box-shadow: none; }

@media (max-width: 640px) {
  .ggipsrc-grid { grid-template-columns: 1fr; }
  .ggipsrc-wide { grid-column: auto; }
  .ggipsrc-wide .ggipsrc-list { column-count: 1; }
  .ggipsrc-hud-t { display: none; }
  .ggipsrc-mark { display: none; }
}
`;
