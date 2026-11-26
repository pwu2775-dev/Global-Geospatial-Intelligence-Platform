/** 天文观测工作台浮窗外壳：与 SolarWorkspace / LaunchAnalyticsWorkspace 同款 FloatingPanel。
 *  内容组件 AstroTopic 自带三分区 SubTabs、表格、图表与 CSV 导出。 */

import FloatingPanel, { makePanelGeom } from "../Layout/FloatingPanel";
import { useAstroStore } from "../../store/astroStore";
import { useCatalog } from "../../i18n/catalog";
import { P6C_SPACE } from "../../i18n/catalogs/p6cSpace";
import AstroTopic from "./AstroTopic";

const geom = makePanelGeom(1080, 760, 45);

export default function AstroWorkspace() {
  const open = useAstroStore((s) => s.open);
  const tx = useCatalog(P6C_SPACE, "p6cSpace");
  if (!open) return null;
  return (
    <FloatingPanel
      title={tx("astroPanelTitle")}
      ariaLabel={tx("astroPanelAria")}
      geom={geom}
      minW={520}
      minH={460}
      onClose={() => useAstroStore.getState().close()}
    >
      {() => <AstroTopic />}
    </FloatingPanel>
  );
}
