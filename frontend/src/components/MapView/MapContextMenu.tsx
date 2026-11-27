/**
 * 地图右键菜单：任意地表点 → 添加图钉 / 查询该点气象 / 位置详情 / 查询附近要素 /
 * 查看并复制经纬度（多格式）。
 *
 * 右键在这个应用里已经被测量工具占用（撤销上一个测点），所以这里跟点击路由
 * （MapInteractions.tsx）同样的"让位"原则：任何取点模式（测量/空间查询/灾害
 * 推演爆心取点）激活时不弹出菜单，交还给它们各自的 contextmenu 处理。
 *
 * 定位用 position:fixed + 地图容器的 getBoundingClientRect()，不依赖菜单在
 * DOM 里具体挂在哪一层的相对定位链——地图容器本身在页面里的偏移（顶部
 * Header、可能的侧栏）都不用关心。
 *
 * 战术终端 / HUD 浮层风格：菜单按「查询 / 标注 / 外部」分组，坐标行内可复制，
 * 每项右侧标出菜单内快捷键（菜单打开时直接按字母键触发，不注册全局快捷键，免得和地图键盘操作冲突）。
 * 经典风格保持原来的平铺菜单。
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { Pin, MapPin, CloudSun, Info, ScanSearch, Droplets, Search, Map as MapIcon, Copy, Check, ChevronDown, ChevronRight, ChevronLeft, Bird, type LucideIcon } from "lucide-react";
import "./MapContextMenu.css";
import { useMap } from "./MapView";
import { useMapStore } from "../../store/mapStore";
import { useDataStore } from "../../store/dataStore";
import { usePinStore } from "../../store/pinStore";
import { useBioStore } from "../../store/bioStore";
import { useSimulationStore } from "../../store/simulationStore";
import { useEarthquakeStore } from "../../store/earthquakeStore";
import { useFloodStore } from "../../store/floodStore";
import { useTsunamiStore } from "../../store/tsunamiStore";
import { useWildfireStore } from "../../store/wildfireStore";
import { useStormStore } from "../../store/stormStore";
import { useEvacuationStore } from "../../store/evacuationStore";
import { useUtilityStore } from "../../store/utilityStore";
import { useAsteroidStore } from "../../store/asteroidStore";
import { useRainPathStore } from "../../store/rainPathStore";
import CoordCopyList from "./CoordCopyList";
import { ohmWebUrl } from "../../utils/openHistoricalMap";
import { wgs84ToGcj02, wgs84ToBd09 } from "../../utils/chinaCoords";
import { subscribeContextMenu } from "../../utils/contextMenuBus";
import { useAppearanceStore } from "../../store/appearanceStore";
import { useI18n } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { MAP_MENU_UI } from "../../i18n/catalogs/mapMenuLinks";
import { toCssPx, viewportW, viewportH } from "../../utils/pageZoom";

interface MenuState { screenX: number; screenY: number; lon: number; lat: number; engine: "maplibre" | "cesium" }

const MENU_W = 200;
const MENU_W_MODERN = 264;
const SUBMENU_W = 190;

const menuLabelStyle: React.CSSProperties = { flex: 1, minWidth: 0, whiteSpace: "normal", overflowWrap: "anywhere", lineHeight: 1.35 };

function MenuAction({ icon: Icon, children, onClick, title, kbd }: { icon: LucideIcon; children: React.ReactNode; onClick: () => void; title?: string; kbd?: string }) {
  return <button type="button" className="ggip-context-row" onClick={onClick} title={title} aria-keyshortcuts={kbd} style={{ height: "auto", alignItems: "flex-start" }}>
    <Icon className="ggip-context-icon" size={16} strokeWidth={1.6} aria-hidden="true" />
    <span style={menuLabelStyle}>{children}</span>
    {kbd && <kbd className="ggip-context-kbd" aria-hidden="true">{kbd}</kbd>}
  </button>;
}

// 搜索引擎直接搜文本坐标，不涉及地图坐标系，无需纠偏。名称在渲染时从目录取出。
const SEARCH_ENGINES: { id: string; icon: string; url: (q: string) => string }[] = [
  { id: "google", icon: "google.svg", url: (q) => `https://www.google.com/search?q=${q}` },
  { id: "bing", icon: "bing.svg", url: (q) => `https://www.bing.com/search?q=${q}` },
  { id: "baidu", icon: "baidu.ico", url: (q) => `https://www.baidu.com/s?wd=${q}` },
  { id: "yandex", icon: "yandex.png", url: (q) => `https://yandex.com/search/?text=${q}` },
  { id: "ddg", icon: "duckduckgo.svg", url: (q) => `https://duckduckgo.com/?q=${q}` },
];

// 跳第三方地图必须按各家使用的坐标系纠偏，否则定位点会偏移几十到几百米：
// 谷歌地图（国际版）直接用 WGS84；腾讯地图用 GCJ-02；百度地图用 BD-09。
// 标注标题在点击时传入，避免把文案冻在模块顶层。
type MarkerLabels = { title: string; body: string };
const EXTERNAL_MAPS: { id: string; icon: string; url: (lon: number, lat: number, labels: MarkerLabels) => string }[] = [
  { id: "google", icon: "google-maps.png", url: (lon, lat) => `https://www.google.com/maps?q=${lat},${lon}` },
  {
    id: "tencent",
    icon: "tencent-maps.ico",
    url: (lon, lat, labels) => {
      const [gLon, gLat] = wgs84ToGcj02(lon, lat);
      return `https://apis.map.qq.com/uri/v1/marker?marker=coord:${gLat},${gLon};title:${labels.title};addr:&referer=ggip`;
    },
  },
  {
    id: "baidu",
    icon: "baidu-maps.ico",
    url: (lon, lat, labels) => {
      const [bLon, bLat] = wgs84ToBd09(lon, lat);
      return `https://api.map.baidu.com/marker?location=${bLat},${bLon}&title=${labels.title}&content=${labels.body}&output=html&coord_type=bd09ll&src=ggip`;
    },
  },
  { id: "apple", icon: "apple-maps.png", url: (lon, lat) => `https://maps.apple.com/frame?center=${lat},${lon}` },
  { id: "earth", icon: "google-earth.ico", url: (lon, lat) => `https://earth.google.com/web/search/${lat},${lon}` },
  { id: "osm", icon: "openstreetmap.svg", url: (lon, lat) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}` },
  { id: "ohm", icon: "openhistoricalmap.svg", url: (lon, lat) => ohmWebUrl(lon, lat, useMapStore.getState().historicalMapYear, 12) },
  { id: "yandex", icon: "yandex-maps.svg", url: (lon, lat) => `https://yandex.com/maps/?ll=${lon}%2C${lat}&z=16` },
];

function ServiceIcon({ file }: { file: string }) {
  return <img src={`/media/services/${file}`} alt="" aria-hidden="true" width={16} height={16}
    style={{ objectFit: "contain", flexShrink: 0 }} />;
}

function SubmenuRow({
  label, icon: Icon, open, opensLeft, onEnter, onLeave, children, kbd,
}: {
  label: string; icon: LucideIcon; open: boolean; opensLeft: boolean;
  onEnter: () => void; onLeave: () => void; children: React.ReactNode; kbd?: string;
}) {
  const submenuRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(-4);
  useLayoutEffect(() => {
    if (!open) { setOffset(-4); return; }
    const el = submenuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    // 新增服务后子菜单更高，向上平移以保留底部边距；极矮窗口用滚动列表。
    const shift = Math.max(8 - rect.top, Math.min(0, window.innerHeight - 8 - rect.bottom));
    if (shift) setOffset((value) => value + shift);
  }, [open, children]);
  return (
    <div className={`ggip-context-branch${opensLeft ? " opens-left" : ""}`} onMouseEnter={onEnter} onMouseLeave={onLeave}>
      <button type="button" className="ggip-context-row" aria-expanded={open} onClick={open ? onLeave : onEnter} aria-keyshortcuts={kbd}>
        <Icon className="ggip-context-icon" size={16} strokeWidth={1.6} aria-hidden="true" />
        <span style={menuLabelStyle}>{label}</span>
        {kbd && <kbd className="ggip-context-kbd ggip-context-kbd--sub" aria-hidden="true">{kbd}</kbd>}
        {opensLeft ? <ChevronLeft className="ggip-context-arrow" size={13} aria-hidden="true" /> : <ChevronRight className="ggip-context-arrow" size={13} aria-hidden="true" />}
      </button>
      {open && (
        <div ref={submenuRef} className="ggip-context-surface ggip-context-submenu" aria-label={label} style={{
          position: "absolute", top: offset, [opensLeft ? "right" : "left"]: "calc(100% + 4px)",
          minWidth: SUBMENU_W,
          maxHeight: "calc(calc(100 * var(--zvh)) - 16px)", overflowY: "auto",
        }}>
          {children}
        </div>
      )}
    </div>
  );
}

export default function MapContextMenu() {
  // tc：context-menu 专用 t（组件内已有局部变量 t 表示按键），避免命名冲突
  const { t: tc } = useI18n();
  const link = useCatalog(MAP_MENU_UI, "mapMenu");
  const map = useMap();
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [showCoords, setShowCoords] = useState(false);
  const [hoverSub, setHoverSub] = useState<"search" | "openin" | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const modern = useAppearanceStore((s) => s.uiStyle) !== "classic";
  const [copied, setCopied] = useState(false);
  // 菜单内快捷键：每次渲染更新「字母 → 动作」表，监听器只在菜单打开时挂一次
  const shortcutsRef = useRef<Record<string, () => void>>({});
  const [position, setPosition] = useState({ left: 8, top: 8 });
  useLayoutEffect(() => {
    if (!menu || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    setPosition({
      // screenX/Y 与 rect 都是视觉像素，换算成 CSS 像素再写 left/top（页面缩放下不偏）
      left: Math.max(8, Math.min(toCssPx(menu.screenX), viewportW() - toCssPx(rect.width) - 8)),
      top: Math.max(8, Math.min(toCssPx(menu.screenY), viewportH() - toCssPx(rect.height) - 8)),
    });
  }, [menu, showCoords]);
  const setSelected = useDataStore((s) => s.setSelected);
  const addPin = usePinStore((s) => s.addPin);
  const setPointQueryRequest = useMapStore((s) => s.setPointQueryRequest);

  // 与 MapInteractions 同一套"让位"判断：任一取点/测量模式激活时不弹菜单。
  const measureMode = useMapStore((s) => s.measureMode);
  const queryMode = useMapStore((s) => s.queryMode);
  const nukePickMode = useSimulationStore((s) => s.pickMode);
  const eqPickMode = useEarthquakeStore((s) => s.pickMode);
  const floodPickMode = useFloodStore((s) => s.pickMode);
  const tsunamiPickMode = useTsunamiStore((s) => s.pickMode);
  const wildfirePickMode = useWildfireStore((s) => s.pickMode);
  const stormPickMode = useStormStore((s) => s.pickMode);
  const evacPickMode = useEvacuationStore((s) => s.pickMode);
  const utilityDrawMode = useUtilityStore((s) => s.drawMode);
  const asteroidPickMode = useAsteroidStore((s) => s.pickMode);
  const blocked = measureMode !== "off" || queryMode !== "off"
    || nukePickMode || eqPickMode || floodPickMode || tsunamiPickMode || wildfirePickMode || stormPickMode || evacPickMode || utilityDrawMode || asteroidPickMode;
  const blockedRef = useRef(blocked); blockedRef.current = blocked;

  useEffect(() => {
    if (!map) return;
    const onCtx = (e: maplibregl.MapMouseEvent) => {
      if (blockedRef.current) return;
      // 三维地球模式下右键点在球体轮廓之外的星空背景上时不弹菜单
      // （跟 MapInteractions 左键点击同一处理，避免对着不存在的地表坐标操作）。
      try {
        if (!map.transform.isPointOnMapSurface(e.point)) return;
      } catch { /* 判断失败时不影响原有行为 */ }
      e.preventDefault();
      const rect = map.getContainer().getBoundingClientRect();
      setMenu({ screenX: rect.left + e.point.x * (rect.width / (map.getContainer().clientWidth || rect.width)), screenY: rect.top + e.point.y * (rect.height / (map.getContainer().clientHeight || rect.height)), lon: e.lngLat.lng, lat: e.lngLat.lat, engine: "maplibre" });
      setShowCoords(false);
      setHoverSub(null);
      setCopied(false);
    };
    map.on("contextmenu", onCtx);
    return () => { map.off("contextmenu", onCtx); };
  }, [map]);

  // 三维 Cesium 工作区经事件总线打开/关闭同一个菜单（它自己检测右键点击、相机移动）
  useEffect(() => subscribeContextMenu(
    (r) => {
      if (blockedRef.current) return;
      setMenu({ screenX: r.screenX, screenY: r.screenY, lon: r.lon, lat: r.lat, engine: r.engine });
      setShowCoords(false);
      setHoverSub(null);
      setCopied(false);
    },
    () => setMenu(null),
  ), []);

  // Esc 关闭（二维三维通用）；新风格下字母键触发对应菜单项（输入框内或带修饰键时不拦截）
  useEffect(() => {
    if (!menu) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") { setMenu(null); return; }
      if (!modern || ev.ctrlKey || ev.metaKey || ev.altKey || ev.repeat) return;
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const fn = shortcutsRef.current[ev.key.toUpperCase()];
      if (fn) { ev.preventDefault(); ev.stopPropagation(); fn(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [menu, modern]);

  // 地图移动/缩放/普通左键点击/Esc → 关闭菜单
  useEffect(() => {
    if (!map || !menu) return;
    const close = () => setMenu(null);
    const onKey = (ev: KeyboardEvent) => { if (ev.key === "Escape") close(); };
    map.on("movestart", close);
    map.on("zoomstart", close);
    map.on("click", close);
    window.addEventListener("keydown", onKey);
    return () => {
      map.off("movestart", close);
      map.off("zoomstart", close);
      map.off("click", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [map, menu]);

  if (!menu) return null;

  const { lon, lat } = menu;
  const act = (fn: () => void) => { fn(); setMenu(null); };

  // 贴边处理：菜单不超出视口右/下边缘
  const vw = viewportW();
  const { left, top } = position;
  // 子菜单默认向右展开，靠近右边缘时改为向左展开，避免飞出视口
  const opensLeft = left + (modern ? MENU_W_MODERN : MENU_W) + SUBMENU_W > vw - 8;
  const searchQuery = encodeURIComponent(`${lat.toFixed(6)},${lon.toFixed(6)}`);

  if (modern) {
    const is2d = menu.engine === "maplibre";
    const copyDecimal = () => {
      const text = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
      void navigator.clipboard?.writeText(text).then(() => setCopied(true), () => setShowCoords(true));
    };
    // 同一张表同时驱动快捷键与显示（三维 Cesium 下没有的项不显示、快捷键也不生效）
    const query: { key: string; icon: LucideIcon; label: string; title?: string; show: boolean; run: () => void }[] = [
      { key: "W", icon: CloudSun, label: tc("ctx.weatherHere"), show: true, run: () => act(() => setSelected({ kind: "weather", lat, lon })) },
      { key: "I", icon: Info, label: tc("ctx.locationDetail"), title: tc("ctx.locationDetailTitle"), show: true, run: () => act(() => setSelected({ kind: "location", lat, lon })) },
      { key: "N", icon: ScanSearch, label: tc("ctx.nearbyFeatures"), show: is2d, run: () => act(() => setPointQueryRequest({ lon, lat })) },
      { key: "B", icon: Bird, label: tc("ctx.nearbySpecies"), title: tc("ctx.nearbySpeciesTitle"), show: is2d, run: () => act(() => useBioStore.getState().requestNearby(lat, lon, 50)) },
      { key: "R", icon: Droplets, label: tc("ctx.rainPath"), title: tc("ctx.rainPathTitle"), show: is2d, run: () => act(() => { void useRainPathStore.getState().request(lon, lat); }) },
    ];
    const mark = [
      { key: "P", icon: Pin, label: tc("ctx.addPin"), show: is2d, run: () => act(() => addPin(lon, lat)) },
    ];
    const keys: Record<string, () => void> = {};
    for (const it of [...query, ...mark]) if (it.show) keys[it.key] = it.run;
    keys.S = () => setHoverSub((h) => (h === "search" ? null : "search"));
    keys.O = () => setHoverSub((h) => (h === "openin" ? null : "openin"));
    keys.C = () => setShowCoords((v) => !v);
    shortcutsRef.current = keys;
    const label = (t: string) => <div className="ggip-context-group" aria-hidden="true">{t}</div>;
    return (
      <div ref={menuRef} className="ggip-context-surface ggip-map-context" aria-label={tc("ctx.menuAria")} role="menu"
        onContextMenu={(e) => e.preventDefault()}
        style={{ position: "fixed", left, top, width: MENU_W_MODERN, zIndex: 60, maxWidth: "calc(calc(100 * var(--zvw)) - 16px)" }}
      >
        <div className="ggip-context-header">
          <div className="ggip-context-heading"><MapPin size={13} strokeWidth={1.6} aria-hidden="true" />{tc("ctx.selectedPosition")}</div>
          <div className="ggip-context-coordinates ggip-context-coordinates--row">
            <span>{Math.abs(lat).toFixed(5)}° {lat >= 0 ? "N" : "S"}, {Math.abs(lon).toFixed(5)}° {lon >= 0 ? "E" : "W"}</span>
            <button type="button" className="ggip-context-copybtn" onClick={copyDecimal} title={tc("ctx.copyDecimal")} aria-label={copied ? tc("ctx.copiedCoord") : tc("ctx.copyDecimal")}>
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
            </button>
          </div>
          {copied && <div className="ggip-context-copied" role="status">{tc("ctx.copied", { text: `${lat.toFixed(6)}, ${lon.toFixed(6)}` })}</div>}
        </div>
        <div className="ggip-context-actions">
          {label(tc("ctx.groupQuery"))}
          {query.filter((it) => it.show).map((it) => (
            <MenuAction key={it.key} icon={it.icon} title={it.title} kbd={it.key} onClick={it.run}>{it.label}</MenuAction>
          ))}
          {is2d && <>
            <div className="ggip-context-divider" />
            {label(tc("ctx.groupMark"))}
            {mark.map((it) => <MenuAction key={it.key} icon={it.icon} kbd={it.key} onClick={it.run}>{it.label}</MenuAction>)}
          </>}
          <div className="ggip-context-divider" />
          {label(tc("ctx.groupExternal"))}
          <SubmenuRow label={tc("ctx.searchHere")} icon={Search} kbd="S" open={hoverSub === "search"} opensLeft={opensLeft}
            onEnter={() => setHoverSub("search")} onLeave={() => setHoverSub(null)}>
            {SEARCH_ENGINES.map((eng) => (
              <button type="button" key={eng.id} className="ggip-context-row" style={{ height: "auto", alignItems: "flex-start" }}
                onClick={() => act(() => window.open(eng.url(searchQuery), "_blank", "noopener,noreferrer"))}>
                <ServiceIcon file={eng.icon} /><span style={menuLabelStyle}>{link(`eng.${eng.id}`)}</span>
              </button>
            ))}
          </SubmenuRow>
          <SubmenuRow label={tc("ctx.openInMaps")} icon={MapIcon} kbd="O" open={hoverSub === "openin"} opensLeft={opensLeft}
            onEnter={() => setHoverSub("openin")} onLeave={() => setHoverSub(null)}>
            {EXTERNAL_MAPS.map((m) => (
              <button type="button" key={m.id} className="ggip-context-row" style={{ height: "auto", alignItems: "flex-start" }}
                onClick={() => act(() => window.open(m.url(lon, lat, { title: link("markerTitle"), body: link("markerBody") }), "_blank", "noopener,noreferrer"))}>
                <ServiceIcon file={m.icon} /><span style={menuLabelStyle}>{link(`map.${m.id}`)}</span>
              </button>
            ))}
          </SubmenuRow>
          <MenuAction icon={Copy} kbd="C" onClick={() => setShowCoords((v) => !v)}>
            {showCoords ? tc("ctx.collapseCoords") : tc("ctx.expandCoords")}<ChevronDown className={`ggip-context-arrow${showCoords ? " expanded" : ""}`} size={13} aria-hidden="true" />
          </MenuAction>
          {showCoords && (
            <div className="ggip-context-copy">
              <CoordCopyList lat={lat} lon={lon} />
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div ref={menuRef} className="ggip-context-surface ggip-map-context" aria-label={tc("ctx.menuAria")}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        position: "fixed", left, top, width: MENU_W, zIndex: 60,
        maxWidth: "calc(calc(100 * var(--zvw)) - 16px)",
      }}
    >
      <div className="ggip-context-header">
        <div className="ggip-context-heading"><Pin size={14} strokeWidth={1.6} aria-hidden="true" />{tc("ctx.selectedPosition")}</div>
        <div className="ggip-context-coordinates">{Math.abs(lat).toFixed(6)}° {lat >= 0 ? "N" : "S"} · {Math.abs(lon).toFixed(6)}° {lon >= 0 ? "E" : "W"}</div>
      </div>
      <div className="ggip-context-actions">

      {/* 图钉/附近要素统计/雨滴流向依赖二维地图图层，三维 Cesium 里没有对应图层，只在二维显示 */}
      {menu.engine === "maplibre" && <MenuAction icon={Pin} onClick={() => act(() => addPin(lon, lat))}>{tc("ctx.addPin")}</MenuAction>}
      <MenuAction icon={CloudSun} onClick={() => act(() => setSelected({ kind: "weather", lat, lon }))}>{tc("ctx.weatherClassic")}</MenuAction>
      <MenuAction icon={Info} title={tc("ctx.locationDetailTitle")} onClick={() => act(() => setSelected({ kind: "location", lat, lon }))}>{tc("ctx.locationDetail")}</MenuAction>
      {menu.engine === "maplibre" && <MenuAction icon={ScanSearch} onClick={() => act(() => setPointQueryRequest({ lon, lat }))}>{tc("ctx.nearbyFeatures")}</MenuAction>}
      {menu.engine === "maplibre" && (
        <MenuAction
          icon={Bird}
          title={tc("ctx.nearbySpeciesTitle")}
          onClick={() => act(() => useBioStore.getState().requestNearby(lat, lon, 50))}
        >
          {tc("ctx.nearbySpecies")}
        </MenuAction>
      )}
      {menu.engine === "maplibre" && <MenuAction icon={Droplets} title={tc("ctx.rainPathTitle")} onClick={() => act(() => { void useRainPathStore.getState().request(lon, lat); })}>{tc("ctx.rainPath")}</MenuAction>}

      <div className="ggip-context-divider" />

      <SubmenuRow label={tc("ctx.searchHere")} icon={Search} open={hoverSub === "search"} opensLeft={opensLeft}
        onEnter={() => setHoverSub("search")} onLeave={() => setHoverSub(null)}>
        {SEARCH_ENGINES.map((eng) => (
          <button type="button" key={eng.id} className="ggip-context-row" style={{ height: "auto", alignItems: "flex-start" }}
            onClick={() => act(() => window.open(eng.url(searchQuery), "_blank", "noopener,noreferrer"))}>
            <ServiceIcon file={eng.icon} /><span style={menuLabelStyle}>{link(`eng.${eng.id}`)}</span>
          </button>
        ))}
      </SubmenuRow>
      <SubmenuRow label={tc("ctx.openInMaps")} icon={MapIcon} open={hoverSub === "openin"} opensLeft={opensLeft}
        onEnter={() => setHoverSub("openin")} onLeave={() => setHoverSub(null)}>
        {EXTERNAL_MAPS.map((m) => (
          <button type="button" key={m.id} className="ggip-context-row" style={{ height: "auto", alignItems: "flex-start" }}
            onClick={() => act(() => window.open(m.url(lon, lat, { title: link("markerTitle"), body: link("markerBody") }), "_blank", "noopener,noreferrer"))}>
            <ServiceIcon file={m.icon} /><span style={menuLabelStyle}>{link(`map.${m.id}`)}</span>
          </button>
        ))}
      </SubmenuRow>

      <div className="ggip-context-divider" />
      <MenuAction icon={Copy} onClick={() => setShowCoords((v) => !v)}>
        {showCoords ? tc("ctx.collapseCoordsClassic") : tc("ctx.expandCoordsClassic")}<ChevronDown className={`ggip-context-arrow${showCoords ? " expanded" : ""}`} size={13} aria-hidden="true" />
      </MenuAction>
      {showCoords && (
        <div className="ggip-context-copy">
          <CoordCopyList lat={lat} lon={lon} />
        </div>
      )}
      </div>
    </div>
  );
}
