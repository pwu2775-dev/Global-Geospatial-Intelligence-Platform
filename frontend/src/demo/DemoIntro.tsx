/**
 * 在线演示的「项目介绍弹窗」：位于欢迎弹窗（DemoWelcome）与使用声明（FirstRunNotice）之间。
 * 顺序：欢迎弹窗 → 项目介绍弹窗 → 使用声明 → 首次启动指引。
 * 通过 hold 属性等待欢迎弹窗淡出后再弹出；关闭淡出结束（onExited）后通知父组件释放使用声明。
 * 看过之后写入 localStorage，下次不再弹出；隐私模式下 localStorage 抛错也能正常关闭。
 * 只在演示构建里渲染（调用方用 isDemo 常量守卫，普通构建摇掉）。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import FadeModal from "../components/common/FadeModal";
import { useCatalog, type Trio } from "../i18n/catalog";

export const DEMO_INTRO_KEY = "ggip-demo-intro";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const DEMO_INTRO_TEXT: Record<string, Trio> = {
  eyebrow: r("项目导览", "PROJECT TOUR", "プロジェクト案内"),
  skip: r("跳过", "Skip", "スキップ"),
  prev: r("上一页", "Back", "戻る"),
  next: r("下一页", "Next", "次へ"),
  finish: r("继续前往使用声明", "Continue to notice", "利用規約へ進む"),
  dotsLabel: r("选择介绍页", "Choose intro slide", "紹介ページを選択"),
  slideOf: r("第 {n} / {total} 页", "Slide {n} of {total}", "{n} / {total} ページ"),
  keyHint: r("支持方向键切换 · Esc 跳过", "Arrow keys to browse · Esc to skip", "矢印キーで切替・Esc でスキップ"),

  "s1.k": r("多源融合画布", "MULTI-SOURCE CANVAS", "多ソース統合マップ"),
  "s1.t": r("在一个地球上联动全球公开情报", "Global open intelligence on one globe", "世界の公開情報を一枚の地球で連携"),
  "s1.d": r(
    "GGIP 将航空、航海、航天、气象、灾害、新闻、能源与经济等公开数据源汇聚到同一张二维 / 球面地图上，支持多图层叠加与自由筛选。",
    "GGIP brings public aviation, maritime, space, weather, hazard, news, energy and economic feeds onto one 2D / globe map with flexible layer overlays.",
    "GGIP は航空・海事・宇宙・気象・災害・ニュース・エネルギー・経済の公開データを一枚の 2D / 球面地図に統合し、自由に重ね合わせられます。",
  ),
  "s1.alt": r("GGIP 西欧上空实时态势地图，展示航班、船舶与降水雷达", "GGIP live map over Western Europe showing aircraft, vessels and precipitation radar", "西欧上空の航空機・船舶・降水レーダーを表示する GGIP 地図"),
  "s1.t1": r("ADS-B 航班与 AIS 船舶", "ADS-B flights & AIS vessels", "ADS-B 航空機・AIS 船舶"),
  "s1.t2": r("MapLibre 二维 / 球面", "MapLibre 2D / Globe", "MapLibre 2D / 球面"),
  "s1.t3": r("多图层实时叠加", "Multi-layer overlays", "多レイヤー重ね合わせ"),

  "s2.k": r("三维地球引擎", "3D EARTH ENGINE", "3D 地球エンジン"),
  "s2.t": r("Cesium 三维地形、城市建筑与昼夜光影", "Cesium 3D terrain, cities and lighting", "Cesium 3D 地形・都市モデル・昼夜表現"),
  "s2.d": r(
    "一键切换到 Cesium 三维地球，从轨道视角平滑俯冲至山脉地形与 PLATEAU 城市建筑群，实时呈现太阳晨昏线与夜光地球。",
    "Switch into Cesium 3D Earth to glide from orbital altitude down to global terrain and PLATEAU 3D urban buildings, with live solar twilight and night lights.",
    "Cesium 3D 地球へ切り替え、軌道高度から山岳地形や PLATEAU 3D 都市モデルへ滑らかに移動。昼夜境界線や夜間光も再現します。",
  ),
  "s2.alt": r("GGIP Cesium 三维地球中的东京城市建筑模型", "GGIP Cesium 3D globe displaying Tokyo 3D buildings", "東京の 3D 都市モデルを表示する GGIP Cesium 3D 地球"),
  "s2.t1": r("全球三维地形", "Global 3D terrain", "全球 3D 地形"),
  "s2.t2": r("PLATEAU / OSM 建筑", "PLATEAU / OSM buildings", "PLATEAU / OSM 建築"),
  "s2.t3": r("昼夜晨昏与大气", "Day / night atmosphere", "昼夜境界・大気表現"),

  "s3.k": r("气象与情景推演", "WEATHER & SCENARIOS", "気象・災害シミュレーション"),
  "s3.t": r("实时气象监测与灾害传播推演", "Live weather monitoring and hazard modeling", "気象監視と災害伝播シミュレーション"),
  "s3.d": r(
    "叠加风场、云图、降水雷达、台风路径、地震与野火，并可在模拟面板中对海啸传播等场景进行参数化推演，直观查看到达时间环。",
    "Overlay wind, clouds, radar, cyclones, earthquakes and wildfires, and run parameterized tsunami propagation models with arrival-time rings.",
    "風・雲・レーダー・台風・地震・山火事を重ねて監視し、津波伝播などのシナリオをパラメータ指定で試算・可視化できます。",
  ),
  "s3.alt": r("GGIP 海啸传播推演面板与海洋传播等值环", "GGIP tsunami propagation simulation panel and concentric arrival rings", "GGIP の津波伝播シミュレーション画面と到達リング"),
  "s3.t1": r("降水雷达与气象场", "Radar & weather layers", "降水レーダー・気象層"),
  "s3.t2": r("海啸与灾害推演", "Tsunami & hazard models", "津波・災害モデル"),
  "s3.t3": r("地震与野火动态", "Earthquakes & wildfires", "地震・山火事監視"),

  "s4.k": r("深空与太阳系", "SOLAR SYSTEM WORKSPACE", "太陽系ワークスペース"),
  "s4.t": r("从近地轨道一路探索至深空太阳系", "Explore from Earth orbit to the outer solar system", "地球軌道から深宇宙の太陽系まで探索"),
  "s4.d": r(
    "独立的太阳系三维工作区呈现行星、卫星、彗星与深空探测器轨道，支持时间倍率回放，并内置月球与火星表面专题视图。",
    "A dedicated 3D Solar System workspace charts planets, moons, comets and deep-space probes with time controls plus Moon and Mars surface views.",
    "独立した 3D 太陽系ワークスペースで惑星・衛星・彗星・探査機の軌道を描画。時間制御や月・火星の表面ビューも搭載します。",
  ),
  "s4.alt": r("GGIP 太阳系三维工作区全景与行星轨道", "GGIP 3D Solar System workspace showing planetary orbits", "惑星軌道を描く GGIP 3D 太陽系ワークスペース"),
  "s4.t1": r("行星与探测器轨道", "Planets & spacecraft", "惑星・探査機軌道"),
  "s4.t2": r("月球 / 火星表面", "Moon & Mars surfaces", "月・火星表面"),
  "s4.t3": r("时间倍率与历元", "Time-lapse ephemeris", "時間制御・天体暦"),

  "s5.k": r("演示版与完整版", "DEMO VS FULL VERSION", "デモ版とフルバージョン"),
  "s5.t": r("桌面完整版解锁实时数据与内置 AI 助手", "Desktop full version unlocks live feeds & AI", "フルバージョンでリアルタイム接続と AI を解放"),
  "s5.d": r(
    "当前在线演示采用定时只读快照。在本地安装开源桌面版后，可接入实时上游数据源、使用内置 AI 助手与 MCP 工具联动地图，并导入本地地理数据。",
    "This online demo uses periodic read-only snapshots. Install the open-source desktop version for live upstream feeds, built-in AI assistant with MCP map tools, and local datasets.",
    "オンラインデモは定期スナップショットの閲覧専用です。オープンソースのデスクトップ版ではリアルタイム接続、MCP 連携 AI アシスタント、ローカルデータ読込が使えます。",
  ),
  "s5.alt": r("GGIP 完整版内置 AI 助手对话与地图自动定位", "GGIP full version built-in AI assistant querying events and focusing the map", "イベントを照会し地図を自動連動させる GGIP AI アシスタント"),
  "s5.t1": r("内置 AI 与 MCP 工具", "Built-in AI & MCP tools", "内蔵 AI・MCP 連携"),
  "s5.t2": r("区域导出与本地数据", "Region export & local data", "領域出力・ローカルデータ"),
  "s5.t3": r("GPL-3.0 开源免费", "GPL-3.0 open source", "GPL-3.0 オープンソース"),
};

const SLIDES = [
  { id: "s1", img: "frame-live-map.webp" },
  { id: "s2", img: "frame-tokyo-3d.webp" },
  { id: "s3", img: "frame-tsunami.webp" },
  { id: "s4", img: "shot-solar-overview.jpg" },
  { id: "s5", img: "frame-ai-agent.webp" },
] as const;

function seen(): boolean {
  try { return localStorage.getItem(DEMO_INTRO_KEY) === "1"; } catch { return false; }
}

export function demoIntroPending(): boolean {
  return !seen();
}

export default function DemoIntro({ hold = false, onDone }: { hold?: boolean; onDone: () => void }) {
  const t = useCatalog(DEMO_INTRO_TEXT, "demoIntro");
  const [want, setWant] = useState(() => !seen());
  const [index, setIndex] = useState(0);
  const primaryBtnRef = useRef<HTMLButtonElement>(null);

  const open = want && !hold;
  const isLast = index === SLIDES.length - 1;
  const slide = SLIDES[index];

  const close = useCallback(() => {
    try { localStorage.setItem(DEMO_INTRO_KEY, "1"); } catch { /* 隐私模式：本次关闭即可 */ }
    setWant(false);
  }, []);

  const goPrev = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);
  const goNext = useCallback(() => {
    if (index >= SLIDES.length - 1) close();
    else setIndex((i) => Math.min(SLIDES.length - 1, i + 1));
  }, [index, close]);

  useEffect(() => {
    if (!open) return;
    primaryBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") { e.preventDefault(); setIndex((i) => Math.min(SLIDES.length - 1, i + 1)); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); setIndex((i) => Math.max(0, i - 1)); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <FadeModal open={open} onClose={close} onExited={onDone} maxWidth={700}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ggip-demo-intro-title"
        className="ggipdi-dlg"
      >
        <style>{CSS}</style>

        {/* Top bar */}
        <div className="ggipdi-top">
          <div className="ggipdi-top-l">
            <img src="/ggip-favicon.svg" alt="" width={20} height={20} />
            <span className="ggipdi-eyebrow">{t("eyebrow")}</span>
            <span className="ggipdi-sep" aria-hidden="true">/</span>
            <span className="ggipdi-count">{String(index + 1).padStart(2, "0")} / {String(SLIDES.length).padStart(2, "0")}</span>
          </div>
          <button type="button" className="ggipdi-skip" onClick={close}>
            {t("skip")}
          </button>
        </div>

        {/* Progress track */}
        <div className="ggipdi-bar" aria-hidden="true">
          <div className="ggipdi-bar-fill" style={{ width: `${((index + 1) / SLIDES.length) * 100}%` }} />
        </div>

        {/* Hero visual */}
        <div className="ggipdi-media">
          <img
            key={slide.img}
            src={`/showcase/${slide.img}`}
            alt={t(`${slide.id}.alt`)}
            loading="eager"
            decoding="async"
          />
          <span className="ggipdi-kicker">{t(`${slide.id}.k`)}</span>
        </div>

        {/* Text body */}
        <div className="ggipdi-body">
          <h2 id="ggip-demo-intro-title" className="ggipdi-title">{t(`${slide.id}.t`)}</h2>
          <p className="ggipdi-desc">{t(`${slide.id}.d`)}</p>
          <div className="ggipdi-tags">
            <span>{t(`${slide.id}.t1`)}</span>
            <span>{t(`${slide.id}.t2`)}</span>
            <span>{t(`${slide.id}.t3`)}</span>
          </div>
        </div>

        {/* Footer controls */}
        <div className="ggipdi-foot">
          <div className="ggipdi-dots-wrap">
            <div className="ggipdi-dots" role="tablist" aria-label={t("dotsLabel")}>
              {SLIDES.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={i === index}
                  aria-current={i === index ? "step" : undefined}
                  aria-label={t("slideOf", { n: i + 1, total: SLIDES.length })}
                  className={`ggipdi-dot${i === index ? " is-active" : ""}`}
                  onClick={() => setIndex(i)}
                />
              ))}
            </div>
            <span className="ggipdi-keyhint">{t("keyHint")}</span>
          </div>

          <div className="ggipdi-actions">
            {index > 0 && (
              <button type="button" className="ggipdi-btn ggipdi-btn-ghost" onClick={goPrev}>
                {t("prev")}
              </button>
            )}
            <button
              ref={primaryBtnRef}
              type="button"
              className={`ggipdi-btn ${isLast ? "ggipdi-btn-finish" : "ggipdi-btn-primary"}`}
              onClick={goNext}
            >
              <span>{isLast ? t("finish") : t("next")}</span>
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M3 8 H12 M8 4 L12 8 L8 12" /></svg>
            </button>
          </div>
        </div>
      </div>
    </FadeModal>
  );
}

const CSS = `
.ggipdi-dlg {
  display: flex;
  flex-direction: column;
  color: var(--text-1);
  background: var(--panel-bg);
}
.ggipdi-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 13px 18px;
  border-bottom: 1px solid var(--border-2, var(--border));
}
.ggipdi-top-l {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.12em;
}
.ggipdi-eyebrow { color: var(--text-1); font-weight: 700; }
.ggipdi-sep { color: var(--text-faint); }
.ggipdi-count { color: var(--accent-hi, var(--live)); }
.ggipdi-skip {
  background: none;
  border: 1px solid transparent;
  padding: 4px 9px;
  font-size: 11.5px;
  color: var(--text-3);
  cursor: pointer;
  transition: color .15s, border-color .15s;
}
.ggipdi-skip:hover {
  color: var(--text-1);
  border-color: var(--border);
}
.ggipdi-bar {
  height: 2px;
  width: 100%;
  background: var(--border-subtle, var(--border));
}
.ggipdi-bar-fill {
  height: 100%;
  background: var(--accent-hi, var(--live));
  transition: width .24s cubic-bezier(.22, .8, .28, 1);
}
.ggipdi-media {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  background: var(--bg);
  overflow: hidden;
  border-bottom: 1px solid var(--border-2, var(--border));
}
.ggipdi-media img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  animation: ggipdiFade .24s ease;
}
@keyframes ggipdiFade {
  from { opacity: 0.4; }
  to { opacity: 1; }
}
.ggipdi-kicker {
  position: absolute;
  left: 14px;
  bottom: 12px;
  padding: 4px 9px;
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.14em;
  color: var(--text);
  background: color-mix(in srgb, var(--bg) 82%, transparent);
  border: 1px solid color-mix(in srgb, var(--border-strong) 80%, transparent);
  backdrop-filter: blur(6px);
}
.ggipdi-body {
  padding: 18px 20px 14px;
  display: grid;
  gap: 10px;
}
.ggipdi-title {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  line-height: 1.32;
  color: var(--text-1);
}
.ggipdi-desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.78;
  color: var(--text-2);
  overflow-wrap: anywhere;
}
.ggipdi-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 2px;
}
.ggipdi-tags span {
  font-family: var(--font-mono);
  font-size: 10.5px;
  padding: 3px 9px;
  border: 1px solid var(--border);
  background: var(--bg-2, var(--surface));
  color: var(--text-2);
}
.ggipdi-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 20px 16px;
  border-top: 1px solid var(--border-2, var(--border));
}
.ggipdi-dots-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.ggipdi-dots {
  display: flex;
  align-items: center;
  gap: 6px;
}
.ggipdi-dot {
  width: 8px;
  height: 8px;
  padding: 0;
  border: 1px solid var(--border-strong, var(--border));
  border-radius: 999px;
  background: transparent;
  cursor: pointer;
  transition: width .18s ease, background .18s ease, border-color .18s ease;
}
.ggipdi-dot.is-active {
  width: 22px;
  background: var(--accent-hi, var(--live));
  border-color: var(--accent-hi, var(--live));
}
.ggipdi-keyhint {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-3);
}
.ggipdi-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}
.ggipdi-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 7px 16px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  border-radius: 3px;
  transition: border-color .15s, background .15s, color .15s;
}
.ggipdi-btn-ghost {
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text-2);
}
.ggipdi-btn-ghost:hover {
  border-color: var(--border-strong);
  color: var(--text-1);
}
.ggipdi-btn-primary {
  border: 1px solid var(--accent-hi, var(--live));
  background: var(--accent-dim, var(--bg-active));
  color: var(--accent-hi, var(--live));
}
.ggipdi-btn-primary:hover {
  background: var(--accent-hi, var(--live));
  color: var(--on-accent);
}
.ggipdi-btn-finish {
  border: 1px solid var(--accent-hi, var(--live));
  background: var(--accent-hi, var(--live));
  color: var(--on-accent);
}
.ggipdi-btn-finish:hover {
  filter: brightness(1.06);
}
@media (max-width: 560px) {
  .ggipdi-top { padding: 11px 14px; }
  .ggipdi-body { padding: 14px 14px 12px; }
  .ggipdi-title { font-size: 15.5px; }
  .ggipdi-foot { padding: 11px 14px 14px; }
  .ggipdi-keyhint { display: none; }
  .ggipdi-actions { width: 100%; justify-content: flex-end; }
}
@media (prefers-reduced-motion: reduce) {
  .ggipdi-media img { animation: none; }
  .ggipdi-bar-fill,
  .ggipdi-dot,
  .ggipdi-btn,
  .ggipdi-skip { transition: none; }
}
`;
