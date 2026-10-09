import { useState } from "react";
import FloatingPanel, { makePanelGeom } from "../Layout/FloatingPanel";
import SubTabs from "../common/SubTabs";
import LocalReceiversPanel from "./LocalReceiversPanel";
const geom = makePanelGeom(500, 620, 54);
export default function LocalReceiversWindow({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<"adsb" | "ais">("adsb");
  return <FloatingPanel title="本地接收机连接" ariaLabel="本地接收机连接窗口" geom={geom} minW={360} minH={320} onClose={onClose}>
    {() => <><SubTabs tabs={[["adsb", "ADS-B 航空器"], ["ais", "AIS 船舶"]] as const} value={kind} onChange={setKind} /><LocalReceiversPanel key={kind} kind={kind} /></>}
  </FloatingPanel>;
}
