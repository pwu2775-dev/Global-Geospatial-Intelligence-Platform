/** 天文观测工作台的全局宿主：与 SolarHost / LaunchAnalyticsHost 一样挂在 Map/Cesium 工作区，
 *  浮窗不随侧栏标签卸载。 */

import { lazy, Suspense } from "react";
import ErrorBoundary from "../common/ErrorBoundary";
import { useAstroStore } from "../../store/astroStore";
import { useCatalog } from "../../i18n/catalog";
import { P6C_SPACE } from "../../i18n/catalogs/p6cSpace";

const AstroWorkspace = lazy(() => import("./AstroWorkspace"));

export default function AstroHost() {
  const open = useAstroStore((s) => s.open);
  const tx = useCatalog(P6C_SPACE, "p6cSpace");
  return open ? (
    <Suspense fallback={<div role="status">{tx("astroLoading")}</div>}>
      <ErrorBoundary variant="layers" label={tx("astroPanelLabel")}>
        <AstroWorkspace />
      </ErrorBoundary>
    </Suspense>
  ) : null;
}
