/** 底图切换器 */

import { useEffect } from "react";
import { useMapStore } from "../../store/mapStore";
import { useWaybackReleases } from "../../hooks/useWaybackReleases";
import { hasAnyMaptilerKey } from "../../utils/maptilerKeys";

const HAS_MAPTILER_KEY = hasAnyMaptilerKey();

const BASEMAPS = [
  // note = 时效/产品语义：把"这是什么产品、数据多新、能不能用于判读近期事件"
  // 讲清楚。此前所有影像源统称"卫星影像"，灾后看灾的用户无法分辨手里的是
  // 多日期镶嵌、年度合成还是近实时帧（2026-08 中尼泥石流案例暴露的缺口）。
  //
  // 注：这里只判断"是否配置过密钥"，不代表密钥当前一定有效——密钥失效时
  // MapView.tsx 的运行时轮询/回退逻辑会在用户点开这两个选项时自动改投到
  // Esri 免密钥底图，这里不做实时可用性探测，避免为一个次要提示文案增加复杂度。
  { id: "carto-dark",     name: "暗色矢量", note: HAS_MAPTILER_KEY ? "矢量参考底图 · 路网/地名周级重建" : "矢量参考底图 · 路网/地名可能滞后数月" },
  { id: "carto-positron", name: "亮色矢量", note: HAS_MAPTILER_KEY ? "矢量参考底图 · 路网/地名周级重建" : "矢量参考底图 · 路网/地名可能滞后数月" },
  { id: "carto-voyager",  name: "巡游矢量", note: HAS_MAPTILER_KEY ? "矢量参考底图 · 路网/地名周级重建" : "矢量参考底图 · 路网/地名可能滞后数月" },
  // MapTiler 高质量底图（有密钥时优先），否则回退 Esri 栅格
  ...(HAS_MAPTILER_KEY
    ? [
        { id: "maptiler-satellite", name: "卫星影像 HD", note: "多日期影像镶嵌 · 采集日期随区域不定，不保证反映近期事件" },
        { id: "maptiler-terrain",   name: "地形晕渲 HD", note: "地形晕渲 · 参考底图" },
      ]
    : [
        { id: "esri-satellite", name: "卫星影像", note: "多日期影像镶嵌 · 采集日期随区域不定，不保证反映近期事件" },
        { id: "esri-terrain",   name: "地形晕渲", note: "地形晕渲 · 参考底图" },
      ]),
  // 无需密钥的额外高质量卫星源
  { id: "eox-s2cloudless", name: "卫星影像·无云合成", note: "Sentinel-2 2025 年度无云合成 · 灾前参考，不反映近期事件" },
  { id: "gibs-truecolor",  name: "卫星影像·近实时",   note: "近实时真彩（约 T-1 日）· 含真实云层，最细仅 z9，只宜宏观判读" },
  { id: "esri-wayback",    name: "历史影像·Wayback", note: "历史发布批次 · 可回溯灾前状态，发布日期≠拍摄日期" },
  { id: "bing-satellite",  name: "卫星影像·Bing",     note: "多日期影像镶嵌 · 采集日期随区域不定" },
  { id: "gsi-pale",        name: "日本·淡色地図",     note: "国土地理院 GSI 淡色地図 · 日本区域最权威参考底图" },
  { id: "gsi-photo",       name: "日本·航空写真",     note: "国土地理院 GSI 航空写真（无缝） · 日本区域高清影像" },
  { id: "osm-standard",    name: "OpenStreetMap", note: "矢量参考底图 · 社区编辑，更新随区域" },
];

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

  const idx = releases.findIndex((r) => r.releaseNum === releaseNum);
  const current = idx >= 0 ? releases[idx] : null;

  if (loading) {
    return <div style={{ fontSize: 10, color: "var(--text-3)", padding: "4px 2px" }}>加载历史批次列表…</div>;
  }
  if (error || releases.length === 0) {
    return <div style={{ fontSize: 10, color: "var(--text-3)", padding: "4px 2px" }}>历史批次列表拉取失败，暂显示最新影像。</div>;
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
          ← 更早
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
          更近 →
        </button>
      </div>
      {current && (
        <div style={{ fontSize: 9, color: "var(--text-3)", letterSpacing: "0.02em" }}>
          第 {releases.length - idx} / {releases.length} 批 · 部分区域影像可到亚米级，具体分辨率随地区而异
        </div>
      )}
      <label style={{
        display: "flex", alignItems: "center", gap: 6, cursor: "pointer", padding: "4px 2px 0",
        fontSize: 10, color: "var(--text-2)",
      }}>
        <input type="checkbox" checked={showDates} onChange={(e) => setShowDates(e.target.checked)} />
        显示各处实际拍摄日期（发布日期≠拍摄日期，同批次内不同区域可能差好几年）
      </label>
    </div>
  );
}

export default function BaseMapSwitcher() {
  // 精确选择器：避免随 mapStore 瞬时字段（cursor 等）每次鼠标移动都重渲染整个底图列表
  const activeBasemapId = useMapStore((s) => s.activeBasemapId);
  const setActiveBasemap = useMapStore((s) => s.setActiveBasemap);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
      {BASEMAPS.map((bm) => {
        const active = activeBasemapId === bm.id;
        return (
          <div key={bm.id}>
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
              <span>{bm.name}</span>
              <span style={{
                fontSize: 9, lineHeight: 1.4, fontWeight: 400,
                color: active ? "var(--text-2)" : "var(--text-3)",
                letterSpacing: "0.01em",
              }}>
                {bm.note}
              </span>
            </span>
            {active && (
              <span style={{ fontSize: 9, color: "var(--accent)", letterSpacing: "0.08em" }}>激活</span>
            )}
            </button>
            {active && bm.id === "esri-wayback" && <WaybackReleasePicker />}
          </div>
        );
      })}
    </div>
  );
}
