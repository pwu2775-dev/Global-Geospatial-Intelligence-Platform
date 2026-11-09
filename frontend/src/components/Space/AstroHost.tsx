/** 天文观测工作台的全局宿主：与 SolarHost / LaunchAnalyticsHost 一样挂在 Map/Cesium 工作区，
 *  浮窗不随侧栏标签卸载。 */

import { lazy, Suspense } from "react";
import ErrorBoundary from "../common/ErrorBoundary";
import { useAstroStore } from "../../store/astroStore";

const AstroWorkspace = lazy(() => import("./AstroWorkspace"));

export default function AstroHost() {
  const open = useAstroStore((s) => s.open);
  return open ? (
    <Suspense fallback={<div role="status">正在加载天文观测工作区…</div>}>
      <ErrorBoundary variant="layers" label="天文观测工作台">
        <AstroWorkspace />
      </ErrorBoundary>
    </Suspense>
  ) : null;
}
