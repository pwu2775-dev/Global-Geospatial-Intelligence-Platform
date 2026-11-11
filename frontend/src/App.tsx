/** GGIP Main Application Component. */

import { lazy, Suspense, useEffect, useState } from "react";
import LandingPage from "./components/Landing/LandingPage";
import DataSourcesPage from "./components/Landing/DataSourcesPage";
import ErrorBoundary from "./components/common/ErrorBoundary";
import { useApplyAppearance } from "./hooks/useAppearance";
import { useLocalReceiversFeed } from "./hooks/useDisplayedTargets";
import { useUIStore } from "./store/uiStore";
import { useEngineStore } from "./store/engineStore";

const MapWorkspace = lazy(() => import("./components/MapView/MapWorkspace"));
const CesiumWorkspace = lazy(() => import("./components/Cesium/CesiumWorkspace"));
const SolarSystemWorkspace = lazy(() => import("./components/SolarSystem/SolarSystemWorkspace"));
const MIN_MAP_WIDTH = 1024;

function useDesktopMapSupport() {
  const [supported, setSupported] = useState(() => window.innerWidth >= MIN_MAP_WIDTH);
  useEffect(() => {
    const update = () => setSupported(window.innerWidth >= MIN_MAP_WIDTH);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return supported;
}

function DesktopRequired() {
  const setView = useUIStore((s) => s.setView);
  return (
    <main style={{
      minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24,
      background: "var(--bg-0)", color: "var(--text-1)", textAlign: "center",
      fontFamily: "var(--font-mono)",
    }}>
      <div style={{ maxWidth: 520 }}>
        <div style={{ color: "var(--accent-hi)", letterSpacing: "0.12em", fontSize: 12 }}>DESKTOP WORKSPACE</div>
        <h1 style={{ fontSize: 24, margin: "18px 0 10px" }}>请使用 PC 浏览器访问</h1>
        <p style={{ color: "var(--text-3)", lineHeight: 1.8, fontSize: 13 }}>
          态势地图包含 WebGL、三维地球和大量实时图层，最低支持宽度为 1024 px。当前设备仍可浏览首页。
        </p>
        <button onClick={() => setView("landing")} style={{
          marginTop: 18, padding: "9px 18px", cursor: "pointer",
          color: "var(--accent-hi)", background: "var(--accent-dim)",
          border: "1px solid var(--accent)", fontFamily: "inherit",
        }}>返回首页</button>
      </div>
    </main>
  );
}

export default function App() {
  const view = useUIStore((s) => s.view);
  const engine = useEngineStore((s) => s.engine);
  const desktopMapSupported = useDesktopMapSupport();
  useApplyAppearance();
  useLocalReceiversFeed();

  if (view === "landing") {
    return <ErrorBoundary label="首页"><LandingPage /></ErrorBoundary>;
  }
  if (view === "sources") {
    return <ErrorBoundary label="数据源与覆盖"><DataSourcesPage /></ErrorBoundary>;
  }
  if (!desktopMapSupported) return <DesktopRequired />;

  const fallbackStyle = { minHeight: "100dvh", display: "grid", placeItems: "center", background: "var(--bg-0)", color: "var(--text-2)" } as const;
  // 三个引擎工作区互斥：同一时刻只挂载一个（MapLibre / 地球 Cesium / 太阳系）
  if (engine === "solar-system") return <ErrorBoundary label="太阳系工作区"><Suspense fallback={<div style={fallbackStyle}>正在加载太阳系工作区…</div>}><SolarSystemWorkspace /></Suspense></ErrorBoundary>;
  if (engine === "cesium") {
    return (
      <ErrorBoundary label="Cesium 三维工作区">
        <Suspense fallback={<div style={fallbackStyle}>正在加载 Cesium 三维工作区…</div>}>
          <CesiumWorkspace />
        </Suspense>
      </ErrorBoundary>
    );
  }
  return (
    <Suspense fallback={<div style={fallbackStyle}>正在加载态势地图…</div>}>
      <MapWorkspace />
    </Suspense>
  );
}
