/** GGIP Main Application Component. */

import { lazy, Suspense, useEffect, useState } from "react";
import { useCatalog } from "./i18n/catalog";
import { P6D_APP_TEXT } from "./i18n/catalogs/p6dApp";
import LandingPage from "./components/Landing/LandingPage";
import DataSourcesPage from "./components/Landing/DataSourcesPage";
import ErrorBoundary from "./components/common/ErrorBoundary";
import { useApplyAppearance } from "./hooks/useAppearance";
import { useLocalReceiversFeed } from "./hooks/useDisplayedTargets";
import { useUIStore } from "./store/uiStore";
import { useEngineStore } from "./store/engineStore";
import { viewportW } from "./utils/pageZoom";

const MapWorkspace = lazy(() => import("./components/MapView/MapWorkspace"));
const CesiumWorkspace = lazy(() => import("./components/Cesium/CesiumWorkspace"));
const SolarSystemWorkspace = lazy(() => import("./components/SolarSystem/SolarSystemWorkspace"));
const MIN_MAP_WIDTH = 1024;

function useDesktopMapSupport() {
  const [supported, setSupported] = useState(() => viewportW() >= MIN_MAP_WIDTH);
  useEffect(() => {
    const update = () => setSupported(viewportW() >= MIN_MAP_WIDTH);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return supported;
}

function DesktopRequired() {
  const setView = useUIStore((s) => s.setView);
  const t = useCatalog(P6D_APP_TEXT, "p6dApp");
  return (
    <main style={{
      minHeight: "calc(100 * var(--zvh))", display: "grid", placeItems: "center", padding: 24,
      background: "var(--bg-0)", color: "var(--text-1)", textAlign: "center",
      fontFamily: "var(--font-mono)",
    }}>
      <div style={{ maxWidth: 520 }}>
        <div style={{ color: "var(--accent-hi)", letterSpacing: "0.12em", fontSize: 12 }}>DESKTOP WORKSPACE</div>
        <h1 style={{ fontSize: 24, margin: "18px 0 10px" }}>{t("desktopRequiredTitle")}</h1>
        <p style={{ color: "var(--text-3)", lineHeight: 1.8, fontSize: 13 }}>
          {t("desktopRequiredDesc")}
        </p>
        <button onClick={() => setView("landing")} style={{
          marginTop: 18, padding: "9px 18px", cursor: "pointer",
          color: "var(--accent-hi)", background: "var(--accent-dim)",
          border: "1px solid var(--accent)", fontFamily: "inherit",
        }}>{t("desktopBackHome")}</button>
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
  const t = useCatalog(P6D_APP_TEXT, "p6dApp");

  if (view === "landing") {
    return <ErrorBoundary label={t("boundaryHome")}><LandingPage /></ErrorBoundary>;
  }
  if (view === "sources") {
    return <ErrorBoundary label={t("boundarySources")}><DataSourcesPage /></ErrorBoundary>;
  }
  if (!desktopMapSupported) return <DesktopRequired />;

  const fallbackStyle = { minHeight: "calc(100 * var(--zvh))", display: "grid", placeItems: "center", background: "var(--bg-0)", color: "var(--text-2)" } as const;
  // 三个引擎工作区互斥：同一时刻只挂载一个（MapLibre / 地球 Cesium / 太阳系）
  if (engine === "solar-system") return <ErrorBoundary label={t("boundarySolar")}><Suspense fallback={<div style={fallbackStyle}>{t("loadingSolar")}</div>}><SolarSystemWorkspace /></Suspense></ErrorBoundary>;
  if (engine === "cesium") {
    return (
      <ErrorBoundary label={t("boundaryCesium")}>
        <Suspense fallback={<div style={fallbackStyle}>{t("loadingCesium")}</div>}>
          <CesiumWorkspace />
        </Suspense>
      </ErrorBoundary>
    );
  }
  return (
    <Suspense fallback={<div style={fallbackStyle}>{t("loadingMap")}</div>}>
      <MapWorkspace />
    </Suspense>
  );
}
