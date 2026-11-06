/** 统计工作台的全局宿主：与 SolarHost 一样挂在 Map/Cesium 工作区，浮窗不随侧栏标签卸载。 */

import { lazy, Suspense } from "react";
import ErrorBoundary from "../common/ErrorBoundary";
import { useLaunchAnalyticsStore } from "../../store/launchAnalyticsStore";

const LaunchAnalyticsWorkspace = lazy(() => import("./LaunchAnalyticsWorkspace"));

export default function LaunchAnalyticsHost() {
  const open = useLaunchAnalyticsStore((s) => s.open);
  return open ? (
    <Suspense fallback={<div role="status">正在加载发射统计工作区…</div>}>
      <ErrorBoundary variant="layers" label="航天发射统计与分析">
        <LaunchAnalyticsWorkspace />
      </ErrorBoundary>
    </Suspense>
  ) : null;
}
