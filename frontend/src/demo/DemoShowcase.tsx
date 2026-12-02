/**
 * 在线演示首页的「向下滚动」介绍区：配图 + 能力介绍 + 仓库 / 微软商店链接。
 * 只在演示构建里渲染（调用方用 isDemo 常量守卫，普通构建会把本组件整个摇掉）。
 * 配图由 scripts/demo/build-demo.mjs 从 docs/images 拷到站点根的 showcase/ 目录。
 */
import { useCatalog, type Trio } from "../i18n/catalog";
import { RELEASES_URL } from "./DemoUi";

const REPO_URL = "https://github.com/pwu2775-dev/Global-Geospatial-Intelligence-Platform";
const STORE_URL = "https://apps.microsoft.com/detail/9N6HH77N1RQT";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const TEXT: Record<string, Trio> = {
  hint: r("向下滚动，了解更多", "Scroll down to learn more", "下へスクロールして詳細を見る"),
  title: r("把全球公开情报放到同一张地图上", "Global open-source intelligence on one map", "世界のオープン情報を一枚の地図に"),
  lead: r(
    "GGIP 是一个开源的全球地理空间情报平台：飞机、船舶、卫星、气象、灾害、新闻、能源、金融与太阳系，几十个公开数据源在同一个二维 / 三维地球上联动。当前页面是只读的在线演示，数据来自定时快照。",
    "GGIP is an open-source global geospatial intelligence platform: aircraft, ships, satellites, weather, disasters, news, energy, finance and the solar system, with dozens of public data sources linked on one 2D / 3D globe. This page is a read-only online demo; data comes from periodic snapshots.",
    "GGIP はオープンソースの地理空間インテリジェンス・プラットフォームです。航空機、船舶、衛星、気象、災害、ニュース、エネルギー、金融、太陽系など数十の公開データソースを 2D / 3D 地球上で連携させます。このページは読み取り専用のオンラインデモで、データは定期スナップショットです。",
  ),
  "f1.t": r("二维与三维地球", "2D and 3D globe", "2D / 3D 地球"),
  "f1.d": r("MapLibre 与 Cesium 双引擎，地形、建筑、昼夜与大气效果。", "Dual MapLibre and Cesium engines with terrain, buildings, day/night and atmosphere.", "MapLibre と Cesium のデュアルエンジン。地形、建物、昼夜、大気表現に対応。"),
  "f2.t": r("海空天实时态势", "Air, sea and space picture", "空・海・宇宙の状況把握"),
  "f2.d": r("飞机、船舶、卫星与航天器，叠加港口、机场与航线。", "Aircraft, ships, satellites and spacecraft, with ports, airports and routes.", "航空機、船舶、衛星、宇宙機に、港湾・空港・航路を重ねて表示。"),
  "f3.t": r("气象与灾害", "Weather and disasters", "気象と災害"),
  "f3.d": r("风场、海流、云图、台风、地震、洪水与野火，并可做灾害推演。", "Wind, currents, clouds, typhoons, earthquakes, floods and wildfires, with hazard simulation.", "風、海流、雲、台風、地震、洪水、山火事に加え、災害シミュレーションも可能。"),
  "f4.t": r("太阳系工作区", "Solar system workspace", "太陽系ワークスペース"),
  "f4.d": r("行星、卫星、航天器轨道与官方模型，从地球一路飞向深空。", "Planets, moons, spacecraft orbits and official models, from Earth out to deep space.", "惑星、衛星、探査機の軌道と公式モデルで、地球から深宇宙まで。"),
  "f5.t": r("新闻、经济与能源", "News, economy and energy", "ニュース・経済・エネルギー"),
  "f5.d": r("实时新闻聚合、汇率与宏观指标、电网与电力数据。", "Live news aggregation, FX and macro indicators, power grid and electricity data.", "ニュース集約、為替・マクロ指標、電力網と電力データ。"),
  "f6.t": r("完整版独有能力", "Full-version only", "フルバージョン限定の機能"),
  "f6.d": r("内置 AI 助手、MCP 接入、区域数据导出、影像拼接与本地数据，全部在你自己的电脑上运行。", "Built-in AI assistant, MCP access, region export, image mosaicking and local data, all running on your own machine.", "AI アシスタント、MCP 接続、地域データのエクスポート、画像モザイク、ローカルデータをすべて手元の PC で実行。"),
  getTitle: r("获取完整版", "Get the full version", "フルバージョンを入手"),
  storeCap: r("从以下渠道获取", "Get it from", "ダウンロード元"),
  repoCap: r("查看源码于", "View source on", "ソースコードはこちら"),
  releaseCap: r("下载安装包", "Download installer", "インストーラー"),
  open: r("进入地图", "Enter the map", "地図を開く"),
  privacy: r("隐私政策", "Privacy", "プライバシー"),
  terms: r("服务条款", "Terms", "利用規約"),
  license: r("开源协议 GPL-3.0", "Open source, GPL-3.0", "オープンソース (GPL-3.0)"),
};

const FEATURES = [
  { id: "f1", img: "shot-cesium-day.jpg" },
  { id: "f2", img: "shot-maritime-singapore.jpg" },
  { id: "f3", img: "shot-cesium-dusk.jpg" },
  { id: "f4", img: "shot-solar-overview.jpg" },
  { id: "f5", img: "shot-gibraltar-strait.jpg" },
  { id: "f6", img: "shot-nyc-3d.jpg" },
] as const;

/** 首屏底部的小提示：点击平滑滚到介绍区。 */
export function DemoScrollHint({ onClick }: { onClick: () => void }) {
  const t = useCatalog(TEXT, "demoShowcase");
  return (
    <button type="button" className="ggipd-hint" onClick={onClick}>
      {t("hint")}
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M6 9l6 6 6-6" /></svg>
    </button>
  );
}

/** 微软商店 / GitHub / Releases 三个圆角徽章；首页下滑区与首次欢迎弹窗共用，样式一致。 */
export function DemoLinkBadges({ withReleases = true }: { withReleases?: boolean }) {
  const t = useCatalog(TEXT, "demoShowcase");
  return (
    <>
          <a className="ggipd-badge" href={STORE_URL} target="_blank" rel="noopener noreferrer">
            <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden><path fill="#f25022" d="M2 2h9.5v9.5H2z" /><path fill="#7fba00" d="M12.5 2H22v9.5h-9.5z" /><path fill="#00a4ef" d="M2 12.5h9.5V22H2z" /><path fill="#ffb900" d="M12.5 12.5H22V22h-9.5z" /></svg>
            <span><small>{t("storeCap")}</small><b>Microsoft Store</b></span>
          </a>
          <a className="ggipd-badge" href={REPO_URL} target="_blank" rel="noopener noreferrer">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" /></svg>
            <span><small>{t("repoCap")}</small><b>GitHub</b></span>
          </a>
          {withReleases && <a className="ggipd-badge" href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--live)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 3v12m0 0l-4.5-4.5M12 15l4.5-4.5M4 20h16" /></svg>
            <span><small>{t("releaseCap")}</small><b>Releases</b></span>
          </a>}
    </>
  );
}

export function DemoShowcase({ onEnter }: { onEnter: () => void }) {
  const t = useCatalog(TEXT, "demoShowcase");
  return (
    <section id="ggip-demo-showcase" className="ggipd-sec">
      <style>{CSS}</style>
      <div className="ggipd-wrap">
        <h2 className="ggipd-h">{t("title")}</h2>
        <p className="ggipd-lead">{t("lead")}</p>
        <div className="ggipd-grid">
          {FEATURES.map((f) => (
            <figure key={f.id} className="ggipd-card">
              <img src={`/showcase/${f.img}`} alt="" loading="lazy" decoding="async" />
              <figcaption>
                <b>{t(`${f.id}.t`)}</b>
                <span>{t(`${f.id}.d`)}</span>
              </figcaption>
            </figure>
          ))}
        </div>
        <h3 className="ggipd-h2">{t("getTitle")}</h3>
        <div className="ggipd-links">
          <DemoLinkBadges />
          <button type="button" className="ggipd-btn" onClick={onEnter}>{t("open")}</button>
        </div>
        <p className="ggipd-foot">{t("license")} · GGIP · <a href="/privacy" style={{ color: "inherit" }}>{t("privacy")}</a> · <a href="/terms" style={{ color: "inherit" }}>{t("terms")}</a></p>
      </div>
    </section>
  );
}

export const BADGE_CSS = `
.ggipd-links { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
.ggipd-badge { display: inline-flex; align-items: center; gap: 12px; padding: 9px 20px 9px 14px; border: 1px solid var(--border); border-radius: 12px; background: rgba(255,255,255,0.04); color: var(--text); text-decoration: none; transition: border-color .15s, background .15s; }
.ggipd-badge:hover { border-color: var(--live); background: rgba(255,255,255,0.08); }
.ggipd-badge span { display: grid; line-height: 1.15; text-align: left; }
.ggipd-badge small { font-size: 10px; color: var(--text-dim); }
.ggipd-badge b { font-size: 17px; font-weight: 600; }
`;

const CSS = BADGE_CSS + `
.ggipd-sec { background: var(--bg); border-top: 1px solid var(--border); padding: 72px 0 56px; }
.ggipd-wrap { max-width: 1120px; margin: 0 auto; padding: 0 24px; }
.ggipd-h { font-family: var(--font-mono); font-size: 22px; letter-spacing: 0.04em; margin: 0 0 14px; color: var(--text); font-weight: 600; }
.ggipd-lead { max-width: 760px; font-size: 14px; line-height: 1.8; color: var(--text-dim); margin: 0 0 36px; }
.ggipd-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
.ggipd-card { margin: 0; border: 1px solid var(--border); background: var(--bg-panel, rgba(255,255,255,0.03)); overflow: hidden; }
.ggipd-card img { display: block; width: 100%; aspect-ratio: 16 / 10; object-fit: cover; }
.ggipd-card figcaption { padding: 12px 14px 14px; display: grid; gap: 6px; }
.ggipd-card b { font-size: 13px; color: var(--text); }
.ggipd-card span { font-size: 12px; line-height: 1.6; color: var(--text-dim); }
.ggipd-h2 { font-family: var(--font-mono); font-size: 14px; letter-spacing: 0.1em; margin: 44px 0 14px; color: var(--accent-cyan, var(--live)); font-weight: 600; }
.ggipd-btn { display: inline-block; border-radius: 12px; padding: 14px 20px; border: 1px solid var(--border); background: transparent; color: var(--text); font: inherit; font-size: 13px; cursor: pointer; text-decoration: none; }
.ggipd-btn:hover { border-color: var(--live); color: var(--live); }
.ggipd-primary { border-color: var(--live); color: var(--live); }
.ggipd-foot { margin: 28px 0 0; font-family: var(--font-mono); font-size: 10px; letter-spacing: 0.1em; color: var(--text-faint); }
.ggipd-hint { position: absolute; left: 50%; bottom: 46px; transform: translateX(-50%); z-index: 9; display: inline-flex; align-items: center; gap: 6px; background: none; border: 0; color: var(--text-dim); font-family: var(--font-mono); font-size: 10px; letter-spacing: 0.12em; cursor: pointer; animation: ggipd-bob 1.8s ease-in-out infinite; }
.ggipd-hint:hover { color: var(--live); }
@keyframes ggipd-bob { 0%,100% { transform: translate(-50%, 0); } 50% { transform: translate(-50%, 4px); } }
@media (max-width: 900px) { .ggipd-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 560px) { .ggipd-grid { grid-template-columns: 1fr; } .ggipd-sec { padding: 48px 0 40px; } }
@media (prefers-reduced-motion: reduce) { .ggipd-hint { animation: none; } }
`;
