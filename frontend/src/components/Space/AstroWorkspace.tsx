/** 天文观测工作台浮窗外壳：与 SolarWorkspace / LaunchAnalyticsWorkspace 同款 FloatingPanel。
 *  内容组件 AstroTopic 自带三分区 SubTabs、表格、图表与 CSV 导出。 */

import FloatingPanel, { makePanelGeom } from "../Layout/FloatingPanel";
import { useAstroStore } from "../../store/astroStore";
import AstroTopic from "./AstroTopic";

const geom = makePanelGeom(1080, 760, 45);

export default function AstroWorkspace() {
  const open = useAstroStore((s) => s.open);
  if (!open) return null;
  return (
    <FloatingPanel
      title="天文观测工作台 · 官方日月事件 / 时序统计 / 台址光污染"
      ariaLabel="天文观测工作区"
      geom={geom}
      minW={520}
      minH={460}
      onClose={() => useAstroStore.getState().close()}
    >
      {() => <AstroTopic />}
    </FloatingPanel>
  );
}
