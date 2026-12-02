/**
 * 测量与空间查询工具栏（Google Earth 风格）——早期就有的一组分析工具，此前只是
 * 光秃秃的图标堆叠 + 浏览器原生 title 提示（出现慢、样式和全局 HUD 完全脱节，
 * 首次使用的人根本不知道这一排图标是干什么的）。这里改成：
 *   1. 悬停即时弹出的自定义提示卡（名称 + 一句用法），样式与应用其它读数浮窗一致；
 *   2. 按功能分两组（测量 / 空间查询），组间留白 + 各自独立描边，而不是一条 1px 分隔线；
 *   3. 补上 aria-label / aria-pressed，纯图标按钮此前对屏幕阅读器完全不可读。
 */

import { useState } from "react";
import { useI18n } from "../../i18n";
import { Mountain, Compass, Shovel } from 'lucide-react';
import { useSiteAnalysisStore, type SiteMode } from '../../store/siteAnalysisStore';
import { useMapStore, type MeasureMode, type QueryMode } from "../../store/mapStore";
import { useMosaicStore, type MosaicDrawMode } from "../../store/mosaicStore";
import { usePlotUiStore } from "../../store/plotUiStore";
import { useImportStore } from "../../store/importStore";
import { useRegionExportStore, type RegionExportDrawMode } from "../../store/regionExportStore";
import { isDemo } from "../../demo";

interface Tool<M extends string> {
  mode: M;
  label: string;
  hint: string;
  icon: React.ReactNode;
}

const MEASURE_TOOLS: Tool<MeasureMode>[] = [
  {
    mode: "distance", label: "tools.distance", hint: "tools.distanceHint",
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
        <rect x="1" y="5" width="14" height="6" />
        <path d="M4 5 L4 8 M7 5 L7 9 M10 5 L10 8 M13 5 L13 9" />
      </svg>
    ),
  },
  {
    mode: "area", label: "tools.area", hint: "tools.areaHint",
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
        <path d="M3 5 L8 2 L14 6 L11 13 L4 12 Z" />
      </svg>
    ),
  },
  {
    mode: "crowd", label: "tools.crowd", hint: "tools.crowdHint",
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.2">
        <circle cx="5" cy="5" r="2" /><circle cx="11" cy="5" r="2" />
        <path d="M2 13 C2 9.5 8 9.5 8 13 M8 13 C8 9.5 14 9.5 14 13" />
      </svg>
    ),
  },
  {
    mode: "route", label: "tools.route", hint: "tools.routeHint",
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
        <circle cx="4" cy="12" r="1.6" /><circle cx="12" cy="4" r="1.6" />
        <path d="M4 10.4 C4 6 12 10 12 5.6" strokeDasharray="2 1.5" />
      </svg>
    ),
  },
  {
    mode: "profile", label: "tools.profile", hint: "tools.profileHint",
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
        <path d="M1 13 L5 6 L8 9 L11 3 L15 13 Z" />
      </svg>
    ),
  },
];

const QUERY_TOOLS: Tool<QueryMode>[] = [
  {
    mode: "rect", label: "tools.rectQuery", hint: "tools.rectQueryHint",
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2 1.5">
        <rect x="2.5" y="3.5" width="11" height="9" />
      </svg>
    ),
  },
  {
    mode: "radius", label: "tools.radiusQuery", hint: "tools.radiusQueryHint",
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
        <circle cx="8" cy="8" r="5.5" strokeDasharray="2 1.5" />
        <path d="M8 8 L13.5 8" />
        <circle cx="8" cy="8" r="1" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    mode: "polygon", label: "tools.polygonQuery", hint: "tools.polygonQueryHint",
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2 1.5">
        <path d="M3 4 L9 2 L14 7 L11 13 L4 11 Z" />
      </svg>
    ),
  },
];

const MOSAIC_TOOLS: Tool<MosaicDrawMode>[] = [
  {
    mode: "rect", label: "tools.mosaicRect", hint: "tools.mosaicRectHint",
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
        <rect x="1.5" y="1.5" width="6" height="6" />
        <rect x="8.5" y="1.5" width="6" height="6" />
        <rect x="1.5" y="8.5" width="6" height="6" />
        <rect x="8.5" y="8.5" width="6" height="6" />
      </svg>
    ),
  },
  {
    mode: "polygon", label: "tools.mosaicPolygon", hint: "tools.mosaicPolygonHint",
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2 1.5">
        <path d="M3 4 L9 2 L14 7 L11 13 L4 11 Z" />
      </svg>
    ),
  },
];

const REGION_EXPORT_TOOLS: Tool<RegionExportDrawMode>[] = [
  {
    mode: "rect", label: "tools.regionRect", hint: "tools.regionRectHint",
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
        <rect x="2" y="2" width="12" height="12" />
        <path d="M2 6 L14 6 M2 10 L14 10 M6 2 L6 14 M10 2 L10 14" strokeWidth="0.9" opacity="0.7" />
      </svg>
    ),
  },
  {
    mode: "polygon", label: "tools.regionPolygon", hint: "tools.regionPolygonHint",
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2 1.5">
        <path d="M3 4 L9 2 L14 7 L11 13 L4 11 Z" />
        <path d="M5 6 L11 6 M5 9 L10 9" strokeDasharray="none" strokeWidth="0.8" opacity="0.7" />
      </svg>
    ),
  },
];

const PLOT_TOOL: Tool<"plot"> = {
  mode: "plot", label: "tools.plot", hint: "tools.plotHint",
  icon: (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
      <rect x="1.5" y="3" width="7" height="5" />
      <path d="M11 13 L14 5 M14 5 L11.6 6.6 M14 5 L14.4 7.8" />
      <path d="M2 12 C5 9.5 7 13.5 10 11" strokeDasharray="2 1.4" />
    </svg>
  ),
};

const IMPORT_TOOL: Tool<"import"> = {
  mode: "import", label: "tools.importData", hint: "tools.importDataHint",
  icon: (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
      <path d="M8 2 V9" />
      <path d="M5 6 L8 9 L11 6" />
      <path d="M3 12 H13" />
    </svg>
  ),
};

function ToolButton<M extends string>({
  tool, active, onClick, roundTop, roundBottom,
}: { tool: Tool<M>; active: boolean; onClick: () => void; roundTop?: boolean; roundBottom?: boolean }) {
  const { t: tt } = useI18n();
  const [hover, setHover] = useState(false);
  const label = tt(tool.label as "tools.distance");
  const hint = tt(tool.hint as "tools.distanceHint");
  return (
    <div style={{ position: "relative" }}>
      <button
        title={label}
        aria-label={`${label}：${hint}`}
        aria-pressed={active}
        onClick={onClick}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={() => setHover(true)}
        onBlur={() => setHover(false)}
        style={{
          width: 34, height: 34,
          display: "flex", alignItems: "center", justifyContent: "center",
          border: `1px solid ${active ? "var(--live)" : "var(--border)"}`,
          borderBottom: roundBottom ? undefined : "none",
          borderTopLeftRadius: roundTop ? 3 : 0, borderTopRightRadius: roundTop ? 3 : 0,
          borderBottomLeftRadius: roundBottom ? 3 : 0, borderBottomRightRadius: roundBottom ? 3 : 0,
          background: active ? "var(--accent-dim)" : "var(--surface)",
          color: active ? "var(--live)" : "var(--text-dim)",
          cursor: "pointer", padding: 0,
        }}
      >
        {tool.icon}
      </button>
      {hover && (
        <div style={{
          position: "absolute", top: "50%", right: "calc(100% + 8px)", transform: "translateY(-50%)",
          zIndex: 30, whiteSpace: "nowrap", pointerEvents: "none",
          background: "var(--bg-1)", border: "1px solid var(--border-strong)",
          backdropFilter: "blur(20px)", padding: "5px 9px",
          fontFamily: "var(--font-mono)", fontSize: 10.5,
          display: "flex", alignItems: "baseline", gap: 8,
        }}>
          <span style={{ color: active ? "var(--live)" : "var(--text)", fontWeight: 700 }}>{label}</span>
          <span style={{ color: "var(--text-3, var(--text-dim))" }}>{hint}</span>
        </div>
      )}
    </div>
  );
}

export default function MeasureToolbar() {
  const { t: tt2 } = useI18n();
  const siteOpen = useSiteAnalysisStore(s => s.open);
  const siteMode = useSiteAnalysisStore(s => s.mode);
  const measureMode   = useMapStore((s) => s.measureMode);
  const setMeasureMode = useMapStore((s) => s.setMeasureMode);
  const queryMode    = useMapStore((s) => s.queryMode);
  const setQueryMode = useMapStore((s) => s.setQueryMode);
  const mosaicDrawMode = useMosaicStore((s) => s.drawMode);
  const setMosaicDrawMode = useMosaicStore((s) => s.setDrawMode);
  const regionExportDrawMode = useRegionExportStore((s) => s.drawMode);
  const setRegionExportDrawMode = useRegionExportStore((s) => s.setDrawMode);

  // 测量 / 空间查询 / 影像拼接 / 区域数据导出四组工具互斥——这里是四者唯一的
  // 开启入口，开一个的同时把另外三组都收掉（测量↔查询的互斥早已在 mapStore
  // 里，这里补上另外两个）。
  const toggleMeasure = (m: MeasureMode) => {
    useSiteAnalysisStore.setState({ open: false });
    setMosaicDrawMode("off"); setRegionExportDrawMode("off");
    setMeasureMode(measureMode === m ? "off" : m);
  };
  const toggleQuery = (m: QueryMode) => {
    useSiteAnalysisStore.setState({ open: false });
    setMosaicDrawMode("off"); setRegionExportDrawMode("off");
    setQueryMode(queryMode === m ? "off" : m);
  };
  const toggleMosaic = (m: MosaicDrawMode) => {
    useSiteAnalysisStore.setState({ open: false });
    if (mosaicDrawMode !== m) { setMeasureMode("off"); setQueryMode("off"); setRegionExportDrawMode("off"); }
    setMosaicDrawMode(mosaicDrawMode === m ? "off" : m);
  };
  const toggleRegionExport = (m: RegionExportDrawMode) => {
    useSiteAnalysisStore.setState({ open: false });
    if (regionExportDrawMode !== m) { setMeasureMode("off"); setQueryMode("off"); setMosaicDrawMode("off"); }
    setRegionExportDrawMode(regionExportDrawMode === m ? "off" : m);
  };

  const plotOpen = usePlotUiStore((s) => s.panelOpen);
  const togglePlot = () => {
    useSiteAnalysisStore.setState({ open: false });
    const opening = !plotOpen;
    if (opening) { setMeasureMode("off"); setQueryMode("off"); setMosaicDrawMode("off"); setRegionExportDrawMode("off"); useImportStore.getState().setPanelOpen(false); }
    usePlotUiStore.getState().setPanelOpen(opening);
  };

  const importOpen = useImportStore((s) => s.panelOpen);
  const toggleImport = () => {
    useSiteAnalysisStore.setState({ open: false });
    const opening = !importOpen;
    if (opening) { setMeasureMode("off"); setQueryMode("off"); setMosaicDrawMode("off"); setRegionExportDrawMode("off"); usePlotUiStore.getState().setPanelOpen(false); }
    useImportStore.getState().setPanelOpen(opening);
  };

  return (
    <div data-map-tools style={{
      position: "absolute",
      // 原生 NavigationControl（缩放+/- 与 visualizePitch 罗盘，共 3 颗按钮）
      // 挂在 .maplibregl-ctrl-top-right，margin-top: 44px + 3×29px 按钮高度，
      // 底边在地图坐标系里到 131px；这里留出清晰间隙，不能再压着 96px 那个
      // 早前就偏小、会被压住一截的旧值。
      top: "calc(var(--header-h) + 140px)",
      right: "calc(var(--right-panel-w, 0px) + 8px)",  // 右侧面板打开时左移避让
      zIndex: 20,
      display: "flex", flexDirection: "column", gap: 8,
      transition: "right 0.18s ease",
    }}>
      <div style={{ boxShadow: "var(--shadow-sm)" }}>
        <ToolButton tool={PLOT_TOOL} active={plotOpen} onClick={togglePlot} roundTop roundBottom />
      </div>

      <div style={{ boxShadow: "var(--shadow-sm)" }}>
        <ToolButton tool={IMPORT_TOOL} active={importOpen} onClick={toggleImport} roundTop roundBottom />
      </div>

      <div aria-label={tt2("tools.siteGroup")} style={{ borderBottom: '1px solid var(--border)', boxShadow: 'var(--shadow-sm)' }}>
        {([{ mode: 'slope', label: 'tools.slope', hint: 'tools.slopeHint', icon: <Mountain size={16} /> },
          { mode: 'aspect', label: 'tools.aspect', hint: 'tools.aspectHint', icon: <Compass size={16} /> },
          { mode: 'earthwork', label: 'tools.earthwork', hint: 'tools.earthworkHint', icon: <Shovel size={16} /> }] as Tool<SiteMode>[]).map(tool =>
          <ToolButton key={tool.mode} tool={tool} active={siteOpen && siteMode === tool.mode} onClick={() => {
            const open = !(siteOpen && siteMode === tool.mode);
            setMeasureMode('off'); setQueryMode('off'); setMosaicDrawMode('off'); setRegionExportDrawMode('off');
            usePlotUiStore.getState().setTool('off');
            useSiteAnalysisStore.setState({ open, mode: tool.mode });
          }} />)}
      </div>

      {/* 测量：距离 / 面积 / 人群估算 / 路线规划 / 地形剖面 */}
      <div style={{ display: "flex", flexDirection: "column", boxShadow: "var(--shadow-sm)" }}>
        {MEASURE_TOOLS.map((t, i) => (
          <ToolButton
            key={t.mode}
            tool={t}
            active={measureMode === t.mode}
            onClick={() => toggleMeasure(t.mode)}
            roundTop={i === 0}
            roundBottom={i === MEASURE_TOOLS.length - 1}
          />
        ))}
      </div>

      {/* 空间查询：矩形 / 圆形半径 / 多边形圈选 */}
      <div style={{ display: "flex", flexDirection: "column", boxShadow: "var(--shadow-sm)" }}>
        {QUERY_TOOLS.map((t, i) => (
          <ToolButton
            key={t.mode}
            tool={t}
            active={queryMode === t.mode}
            onClick={() => toggleQuery(t.mode)}
            roundTop={i === 0}
            roundBottom={i === QUERY_TOOLS.length - 1}
          />
        ))}
      </div>

      {/* 高分辨率影像拼接导出：矩形拖拽 / 多边形圈选（演示版需要实时后端，不显示） */}
      {!isDemo && (
      <div style={{ display: "flex", flexDirection: "column", boxShadow: "var(--shadow-sm)" }}>
        {MOSAIC_TOOLS.map((t, i) => (
          <ToolButton
            key={t.mode}
            tool={t}
            active={mosaicDrawMode === t.mode}
            onClick={() => toggleMosaic(t.mode)}
            roundTop={i === 0}
            roundBottom={i === MOSAIC_TOOLS.length - 1}
          />
        ))}
      </div>
      )}

      {/* 区域数据导出（高程/路网/行政区划）：矩形拖拽 / 多边形圈选（演示版需要实时后端，不显示） */}
      {!isDemo && (
      <div style={{ display: "flex", flexDirection: "column", boxShadow: "var(--shadow-sm)" }}>
        {REGION_EXPORT_TOOLS.map((t, i) => (
          <ToolButton
            key={t.mode}
            tool={t}
            active={regionExportDrawMode === t.mode}
            onClick={() => toggleRegionExport(t.mode)}
            roundTop={i === 0}
            roundBottom={i === REGION_EXPORT_TOOLS.length - 1}
          />
        ))}
      </div>
      )}
    </div>
  );
}
