/** 底图切换器 */

import { useEffect, useState } from "react";
import apiClient from "../../api/client";
import { basemapEntries, MAPTILER_KEY_NAME } from "../../utils/basemapEntries";
import { basemapRequirementNotices } from "../../utils/layerRequirements";
import { useUIStore } from "../../store/uiStore";
import { isOverlayableBasemap } from "../../utils/basemapTiles";
import { useMapStore } from "../../store/mapStore";
import { useWaybackReleases } from "../../hooks/useWaybackReleases";
import { hasAnyMaptilerKey } from "../../utils/maptilerKeys";
import { OHM_BASEMAP_ID } from "../../utils/openHistoricalMap";
import HistoricalYearControl from "./HistoricalYearControl";
import KeylessBasemapNotice from "./KeylessBasemapNotice";

const HAS_MAPTILER_KEY = hasAnyMaptilerKey();

/** 服务端密钥是否已配置（/keys/status 的 configured，只读这一项）。请求失败时为空对象 = 状态未知、不锁定。 */
function useServerKeyStatus(): Record<string, boolean> {
  const [status, setStatus] = useState<Record<string, boolean>>({});
  useEffect(() => {
    let alive = true;
    apiClient.get("/keys/status").then(({ data }) => {
      if (!alive) return;
      const out: Record<string, boolean> = {};
      for (const s of (data?.sources ?? []) as { id?: string; configured?: boolean }[]) if (s.id) out[s.id] = !!s.configured;
      setStatus(out);
    }).catch(() => { /* 后端不可用：不锁定，仍显示固定提示 */ });
    return () => { alive = false; };
  }, []);
  return status;
}

/** 与图层面板前置条件提示同一样式（9 号字 + 左侧色条）。blocked 用醒目色。 */
function ReqLine({ blocked, children }: { blocked?: boolean; children: React.ReactNode }) {
  const color = blocked ? "var(--elevated)" : "var(--text-faint)";
  return (
    <div style={{ fontSize: 9, lineHeight: 1.5, color, borderLeft: `2px solid ${color}`, paddingLeft: 6, margin: "4px 9px 2px", overflowWrap: "anywhere" }}>
      {children}
    </div>
  );
}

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
  const serverKeys = useServerKeyStatus();
  // 点过的锁定底图：展开「去密钥面板填写」提示
  const [lockedOpen, setLockedOpen] = useState<string | null>(null);
  const entries = basemapEntries(HAS_MAPTILER_KEY, serverKeys);
  const keyLabel = (name: string) => (name === MAPTILER_KEY_NAME ? tBm("basemap.maptilerKeyName") : name);
  const goKeys = () => useUIStore.setState({ sidebarTab: "keys" });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
      <div style={{ fontSize: 9, color: "var(--text-3)", padding: "2px 0 4px", lineHeight: 1.5 }}>
        {tBm("basemap.hint")}
      </div>
      <KeylessBasemapNotice />
      {entries.map((entry) => {
        const bm = entry.option;
        const locked = entry.locked;
        const active = !locked && activeBasemapId === bm.id;
        const ovIdx = locked ? -1 : overlays.indexOf(bm.id);
        const overlaid = ovIdx >= 0;
        const op = opacity[bm.id] ?? 1;
        const notices = locked ? [] : basemapRequirementNotices(bm.id, HAS_MAPTILER_KEY, language, serverKeys);
        return (
          <div key={entry.key} data-basemap-id={bm.id} data-locked={locked ? "" : undefined}>
            {/* 卡片外框是普通容器：「+叠」不能嵌在切换按钮里（button 套 button 是无效 HTML，React 会报 validateDOMNesting） */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                width: "100%",
                border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`,
                fontSize: 11,
                fontWeight: active ? 700 : 400,
                background: active ? "var(--accent-dim)" : "transparent",
                color: active ? "var(--accent-hi)" : locked ? "var(--text-3)" : "var(--text-2)",
                transition: "all 0.1s",
                letterSpacing: "0.02em",
                opacity: locked ? 0.5 : 1,
                borderStyle: locked ? "dashed" : "solid",
              }}
            >
            <button
              onClick={() => (locked ? setLockedOpen((k) => (k === entry.key ? null : entry.key)) : setActiveBasemap(bm.id))}
              aria-disabled={locked ? true : undefined}
              title={locked ? tBm("basemap.lockedHint", { name: keyLabel(locked.keyName) }) : undefined}
              style={{
                cursor: locked ? "not-allowed" : "pointer",
                flex: 1, minWidth: 0, display: "flex", alignItems: "center", justifyContent: "space-between",
                padding: "6px 0 6px 9px", border: "none", background: "transparent",
                color: "inherit", font: "inherit", fontWeight: "inherit", letterSpacing: "inherit", textAlign: "left",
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
              {active && (
                <span style={{ fontSize: 9, color: "var(--accent)", letterSpacing: "0.08em", whiteSpace: "nowrap", flexShrink: 0, marginLeft: 8 }}>{tBm("basemap.baseLayer")}</span>
              )}
            </button>
            <span style={{ display: "flex", alignItems: "center", flexShrink: 0, padding: "0 9px 0 8px" }}>
              {isOverlayableBasemap(bm.id) && !active && !locked && (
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
            </div>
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
            {locked && (lockedOpen === entry.key ? (
              <ReqLine blocked>
                {tBm("basemap.lockedHint", { name: keyLabel(locked.keyName) })}{" "}
                <button onClick={goKeys} style={{ padding: 0, border: "none", background: "transparent", cursor: "pointer", color: "var(--accent-hi)", fontSize: "inherit", textDecoration: "underline", textUnderlineOffset: 2 }}>
                  {tBm("basemap.keylessGo")}
                </button>
              </ReqLine>
            ) : (
              <ReqLine>{tBm("basemap.lockedNote", { name: keyLabel(locked.keyName) })}</ReqLine>
            ))}
            {notices.map((n, i) => <ReqLine key={i} blocked={n.level === "blocked"}>{n.text}</ReqLine>)}
            <a data-basemap-source href={bm.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ display: "block", margin: "0 9px 7px", fontSize: 9, lineHeight: 1.4, color: "var(--text-3)", overflowWrap: "anywhere" }}>{tBm("basemap.source", { source: localizedBasemapSource(bm.id, language, bm.source) })}</a>
            {active && bm.id === "esri-wayback" && <WaybackReleasePicker />}
            {active && bm.id === OHM_BASEMAP_ID && <HistoricalYearControl />}
          </div>
        );
      })}
    </div>
  );
}
