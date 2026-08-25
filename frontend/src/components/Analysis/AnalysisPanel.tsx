/**
 * 统计分析面板——密度分析 + 设施覆盖分析的控制与实时统计读数。
 * 图层本体（DensityGrid / CoverageBuffers）挂在 MapWorkspace 里持续渲染，
 * 这里只是控制它们的参数并把计算结果如实、完整地念出来。
 */

import { useAnalysisStore, type DensitySource, type CoverageFacility } from "../../store/analysisStore";

const segBtn = (active: boolean): React.CSSProperties => ({
  flex: 1, padding: "6px 4px", fontSize: 11, cursor: "pointer",
  fontWeight: active ? 700 : 400,
  border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`,
  background: active ? "var(--accent-dim)" : "transparent",
  color: active ? "var(--accent-hi)" : "var(--text-2)",
});

function Toggle({ label, sub, checked, onChange }: { label: string; sub: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", gap: 10, padding: "6px 0" }}>
      <div>
        <div style={{ fontSize: 12, color: "var(--text-1)" }}>{label}</div>
        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 1 }}>{sub}</div>
      </div>
      <div className="toggle-switch" style={{ flexShrink: 0 }}>
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="toggle-slider" />
      </div>
    </label>
  );
}

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, padding: "3px 0" }}>
      <span style={{ color: "var(--text-3)" }}>{label}</span>
      <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>{value}</span>
    </div>
  );
}

function Hint({ text }: { text: string }) {
  return (
    <div style={{ fontSize: 10, lineHeight: 1.6, color: "var(--elevated)", borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginTop: 6 }}>
      {text}
    </div>
  );
}

function DensitySection() {
  const enabled = useAnalysisStore((s) => s.densityEnabled);
  const source = useAnalysisStore((s) => s.densitySource);
  const cellKm = useAnalysisStore((s) => s.densityCellKm);
  const stats = useAnalysisStore((s) => s.densityStats);
  const setEnabled = useAnalysisStore((s) => s.setDensityEnabled);
  const setSource = useAnalysisStore((s) => s.setDensitySource);
  const setCellKm = useAnalysisStore((s) => s.setDensityCellKm);

  return (
    <div>
      <div className="section-label">密度分析</div>
      <Toggle label="显示密度网格" sub="按真实公里数切网格，统计当前视野内的目标密度" checked={enabled} onChange={setEnabled} />

      {enabled && (
        <>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, marginBottom: 3 }}>数据源</div>
          <div style={{ display: "flex", gap: 1, marginBottom: 8 }}>
            {([["ships", "船舶"], ["aircraft", "航班"], ["both", "两者"]] as [DensitySource, string][]).map(([id, name]) => (
              <button key={id} onClick={() => setSource(id)} style={segBtn(source === id)}>{name}</button>
            ))}
          </div>

          <div style={{ fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>格子边长</div>
          <div style={{ display: "flex", gap: 1, marginBottom: 10 }}>
            {[5, 10, 20, 50].map((km) => (
              <button key={km} onClick={() => setCellKm(km)} style={segBtn(cellKm === km)}>{km}km</button>
            ))}
          </div>

          <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 10px" }}>
            {!stats ? (
              <div style={{ fontSize: 10, color: "var(--text-3)" }}>统计中…</div>
            ) : stats.overflow ? (
              <Hint text={`当前视野在 ${stats.cellKm}km 格子下需要 ${stats.totalCells} 格，超出可渲染上限——放大地图或调大格子边长再看`} />
            ) : (
              <>
                <StatRow label="视野内目标总数" value={`${stats.totalPoints} 个`} />
                <StatRow label="有目标的格子" value={`${stats.cellsWithData} / ${stats.totalCells} 格`} />
                <StatRow label="最高密度格子" value={`${stats.maxCount} 个/格`} />
                <StatRow label="平均密度（有目标的格子）" value={`${stats.avgCount.toFixed(1)} 个/格`} />
                <StatRow label="格子边长" value={`${stats.cellKm} km`} />
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

const FACILITY_LABEL: Record<CoverageFacility, string> = { substations: "变电站", telecom: "通信数据中心" };
const FACILITY_TOGGLE_LABEL: Record<CoverageFacility, string> = { substations: "「输电线网」分组下的「变电站」", telecom: "「基础设施」分组下的「通信网络」" };
const FACILITY_DEFAULT_RADIUS: Record<CoverageFacility, number> = { substations: 5, telecom: 15 };

function CoverageSection() {
  const enabled = useAnalysisStore((s) => s.coverageEnabled);
  const facility = useAnalysisStore((s) => s.coverageFacility);
  const radiusKm = useAnalysisStore((s) => s.coverageRadiusKm);
  const stats = useAnalysisStore((s) => s.coverageStats);
  const setEnabled = useAnalysisStore((s) => s.setCoverageEnabled);
  const setFacility = useAnalysisStore((s) => s.setCoverageFacility);
  const setRadiusKm = useAnalysisStore((s) => s.setCoverageRadiusKm);

  return (
    <div style={{ marginTop: 20 }}>
      <div className="section-label">设施覆盖分析</div>
      <Toggle label="显示服务半径缓冲区" sub="示意性几何缓冲，非官方公布的真实服务范围" checked={enabled} onChange={setEnabled} />

      {enabled && (
        <>
          <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, marginBottom: 3 }}>设施类型</div>
          <div style={{ display: "flex", gap: 1, marginBottom: 8 }}>
            {(["substations", "telecom"] as CoverageFacility[]).map((id) => (
              <button key={id} onClick={() => { setFacility(id); setRadiusKm(FACILITY_DEFAULT_RADIUS[id]); }} style={segBtn(facility === id)}>
                {FACILITY_LABEL[id]}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--text-3)", marginBottom: 3 }}>
            <span>服务半径</span>
            <span style={{ color: "var(--accent-hi)", fontFamily: "var(--font-mono)" }}>{radiusKm} km</span>
          </div>
          <input type="range" min={1} max={30} step={1} value={radiusKm}
            onChange={(e) => setRadiusKm(Number(e.target.value))}
            style={{ width: "100%", accentColor: "var(--accent, #44ff88)", marginBottom: 10 }} />

          <div style={{ border: "1px solid var(--border-2)", background: "var(--bg-2)", padding: "8px 10px" }}>
            {!stats ? (
              <div style={{ fontSize: 10, color: "var(--text-3)" }}>统计中…</div>
            ) : !stats.layerActive ? (
              <Hint text={`请先在「图层」面板开启${FACILITY_TOGGLE_LABEL[facility]}图层，否则查不到设施位置`} />
            ) : (
              <>
                <StatRow label="视野内设施数量" value={`${stats.facilityCount} 处`} />
                <StatRow label="服务半径" value={`${stats.radiusKm} km`} />
                <StatRow label="缓冲区总面积" value={`${stats.totalAreaKm2.toLocaleString(undefined, { maximumFractionDigits: 0 })} km²`} />
                {stats.facilityCount > 1 && <Hint text="总面积为各设施缓冲区面积之和，重叠部分未去重，实际覆盖面积会更小" />}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default function AnalysisPanel() {
  return (
    <div>
      <DensitySection />
      <CoverageSection />
    </div>
  );
}
