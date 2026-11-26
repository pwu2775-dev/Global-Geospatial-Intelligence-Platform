/** 底图切换器 */

import { useEffect } from "react";
import { basemapCatalog } from "../../utils/basemapCatalog";
import { isOverlayableBasemap } from "../../utils/basemapTiles";
import { useMapStore } from "../../store/mapStore";
import { useWaybackReleases } from "../../hooks/useWaybackReleases";
import { hasAnyMaptilerKey } from "../../utils/maptilerKeys";
import { OHM_BASEMAP_ID } from "../../utils/openHistoricalMap";
import HistoricalYearControl from "./HistoricalYearControl";

const HAS_MAPTILER_KEY = hasAnyMaptilerKey();

const BASEMAPS = basemapCatalog(HAS_MAPTILER_KEY);

import { useI18n } from "../../i18n";
import { localizedBasemapName, localizedBasemapNote, localizedBasemapSource } from "../../i18n/basemapNames";
/** Wayback 批次选择——发布批次列表 + 上一批/下一批步进，出现在"历史影像·Wayback"下方。 */
function WaybackReleasePicker() {
  const { releases, loading, error } = useWaybackReleases();
  const releaseNum = useMapStore((s) => s.waybackReleaseNum);
  const setReleaseNum = useMapStore((s) => s.setWaybackReleaseNum);
  const showDates = useMapStore((s) => s.showWaybackDates);
  const setShowDates = useMapStore((s) => s.setShowWaybackDates);

  // 批次列表到位后，若还没选过日期，默认落到最新一批（releases[0] 已按日期新→旧排序）。
  useEffect(() => {
    if (releaseNum == null && releases.length > 0) setReleaseNum(releases[0].releaseNum);
  }, [releases, releaseNum, setReleaseNum]);

  const { t: tWb } = useI18n();
  const idx = releases.findIndex((r) => r.releaseNum === releaseNum);
  const current = idx >= 0 ? releases[idx] : null;

  if (loading) {
    return <div style={{ fontSize: 10, color: "var(--text-3)", padding: "4px 2px" }}>{tWb("basemap.wbLoading")}</div>;
  }
  if (error || releases.length === 0) {
    return <div style={{ fontSize: 10, color: "var(--text-3)", padding: "4px 2px" }}>{tWb("basemap.wbError")}</div>;
  }

  // 拖拽方向要符合直觉：左=更早，右=更近。releases 本身是新→旧排好序的（idx 0 最新），
  // 滑块位置 pos 反过来，0 在最左＝最旧的一批，方便一拖到底就看到"最早能看到的样子"。
  const oldest = releases[releases.length - 1];
  const newest = releases[0];
  const pos = idx >= 0 ? releases.length - 1 - idx : releases.length - 1;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: "8px 2px 2px" }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: "var(--accent-hi)", textAlign: "center" }}>
        {current?.date ?? newest.date}
      </div>
      <input
        type="range"
        min={0}
        max={releases.length - 1}
        value={pos}
        onChange={(e) => setReleaseNum(releases[releases.length - 1 - Number(e.target.value)].releaseNum)}
        style={{ width: "100%", cursor: "pointer", accentColor: "var(--accent, #44ff88)" }}
      />
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)" }}>
        <span>{oldest.date}</span>
        <span>{newest.date}</span>
      </div>
      <div style={{ display: "flex", gap: 4 }}>
        <button
          disabled={idx < 0 || idx >= releases.length - 1}
          onClick={() => idx >= 0 && idx < releases.length - 1 && setReleaseNum(releases[idx + 1].releaseNum)}
          style={{
            flex: 1, padding: "4px 6px", fontSize: 10, cursor: "pointer",
            background: "transparent", color: "var(--text-2)", border: "1px solid var(--border-2)",
            opacity: idx < 0 || idx >= releases.length - 1 ? 0.4 : 1,
          }}
        >
          {tWb("basemap.wbOlder")}
        </button>
        <button
          disabled={idx <= 0}
          onClick={() => idx > 0 && setReleaseNum(releases[idx - 1].releaseNum)}
          style={{
            flex: 1, padding: "4px 6px", fontSize: 10, cursor: "pointer",
            background: "transparent", color: "var(--text-2)", border: "1px solid var(--border-2)",
            opacity: idx <= 0 ? 0.4 : 1,
          }}
        >
          {tWb("basemap.wbNewer")}
        </button>
      </div>
      {current && (
        <div style={{ fontSize: 9, color: "var(--text-3)", letterSpacing: "0.02em" }}>
          {tWb("basemap.wbBatch", { i: releases.length - idx, total: releases.length })}
        </div>
      )}
      <label style={{
        display: "flex", alignItems: "center", gap: 6, cursor: "pointer", padding: "4px 2px 0",
        fontSize: 10, color: "var(--text-2)",
      }}>
        <input type="checkbox" checked={showDates} onChange={(e) => setShowDates(e.target.checked)} />
        {tWb("basemap.wbDates")}
      </label>
    </div>
  );
}

export default function BaseMapSwitcher() {
  const { t: tBm, language } = useI18n();
  // 精确选择器：避免随 mapStore 瞬时字段（cursor 等）每次鼠标移动都重渲染整个底图列表
  const activeBasemapId = useMapStore((s) => s.activeBasemapId);
  const setActiveBasemap = useMapStore((s) => s.setActiveBasemap);
  const overlays = useMapStore((s) => s.basemapOverlays);
  const opacity = useMapStore((s) => s.basemapOpacity);
  const toggleOverlay = useMapStore((s) => s.toggleBasemapOverlay);
  const setOpacity = useMapStore((s) => s.setBasemapOpacity);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
      <div style={{ fontSize: 9, color: "var(--text-3)", padding: "2px 0 4px", lineHeight: 1.5 }}>
        {tBm("basemap.hint")}
      </div>
      {BASEMAPS.map((bm) => {
        const active = activeBasemapId === bm.id;
        const ovIdx = overlays.indexOf(bm.id);
        const overlaid = ovIdx >= 0;
        const op = opacity[bm.id] ?? 1;
        return (
          <div key={bm.id} data-basemap-id={bm.id}>
            <button
              onClick={() => setActiveBasemap(bm.id)}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                width: "100%",
                padding: "6px 9px",
                border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`,
                cursor: "pointer",
                fontSize: 11,
                fontWeight: active ? 700 : 400,
                background: active ? "var(--accent-dim)" : "transparent",
                color: active ? "var(--accent-hi)" : "var(--text-2)",
                textAlign: "left",
                transition: "all 0.1s",
                letterSpacing: "0.02em",
              }}
            >
            <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
              <span>{localizedBasemapName(bm.id, language, bm.name)}</span>
              <span style={{
                fontSize: 9, lineHeight: 1.4, fontWeight: 400,
                color: active ? "var(--text-2)" : "var(--text-3)",
                letterSpacing: "0.01em",
                overflowWrap: "anywhere",
              }}>
                {localizedBasemapNote(bm.id, language, bm.note)}
              </span>
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0, marginLeft: 8 }}>
              {active && (
                <span style={{ fontSize: 9, color: "var(--accent)", letterSpacing: "0.08em", whiteSpace: "nowrap" }}>{tBm("basemap.baseLayer")}</span>
              )}
              {isOverlayableBasemap(bm.id) && !active && (
                <button
                  title={overlaid ? tBm("basemap.unOverlay") : tBm("basemap.overlay")}
                  onClick={(e) => { e.stopPropagation(); toggleOverlay(bm.id); }}
                  style={{
                    fontSize: 9, padding: "1px 6px", cursor: "pointer", whiteSpace: "nowrap",
                    border: `1px solid ${overlaid ? "var(--accent)" : "var(--border-2)"}`,
                    background: overlaid ? "var(--accent-dim)" : "transparent",
                    color: overlaid ? "var(--accent-hi)" : "var(--text-3)",
                  }}
                >{overlaid ? tBm("basemap.overlayOn", { n: ovIdx + 1 }) : tBm("basemap.overlayOff")}</button>
              )}
            </span>
            </button>
            {(overlaid || (active && isOverlayableBasemap(bm.id))) && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, margin: "4px 9px 6px" }}>
                <span style={{ fontSize: 9, color: "var(--text-3)", flexShrink: 0, width: 52 }}>
                  {overlaid ? tBm("basemap.opacityOverlay", { n: ovIdx + 1 }) : tBm("basemap.opacityBase")}
                </span>
                <input
                  type="range" min={0} max={1} step={0.01} value={op}
                  onChange={(e) => setOpacity(bm.id, Number(e.target.value))}
                  style={{ flex: 1, height: 10, accentColor: "var(--accent)", cursor: "pointer" }}
                />
                <span style={{ fontSize: 9, color: "var(--text-2)", fontFamily: "var(--font-mono)", width: 30, textAlign: "right" }}>
                  {Math.round(op * 100)}%
                </span>
              </div>
            )}
            <a data-basemap-source href={bm.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ display: "block", margin: "0 9px 7px", fontSize: 9, lineHeight: 1.4, color: "var(--text-3)", overflowWrap: "anywhere" }}>{tBm("basemap.source", { source: localizedBasemapSource(bm.id, language, bm.source) })}</a>
            {active && bm.id === "esri-wayback" && <WaybackReleasePicker />}
            {active && bm.id === OHM_BASEMAP_ID && <HistoricalYearControl />}
          </div>
        );
      })}
    </div>
  );
}
