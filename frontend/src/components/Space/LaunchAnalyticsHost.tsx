/** 统计工作台的全局宿主：与 SolarHost 一样挂在 Map/Cesium 工作区，浮窗不随侧栏标签卸载。 */

import { lazy, Suspense } from "react";
import ErrorBoundary from "../common/ErrorBoundary";
import { useLaunchAnalyticsStore } from "../../store/launchAnalyticsStore";
import { useCatalog } from "../../i18n/catalog";
import { P6C_SPACE } from "../../i18n/catalogs/p6cSpace";

const LaunchAnalyticsWorkspace = lazy(() => import("./LaunchAnalyticsWorkspace"));

export default function LaunchAnalyticsHost() {
  const open = useLaunchAnalyticsStore((s) => s.open);
  const tx = useCatalog(P6C_SPACE, "p6cSpace");
  return open ? (
    <Suspense fallback={<div role="status">{tx("analyticsLoading")}</div>}>
      <ErrorBoundary variant="layers" label={tx("analyticsPanelLabel")}>
        <LaunchAnalyticsWorkspace />
      </ErrorBoundary>
    </Suspense>
  ) : null;
}
