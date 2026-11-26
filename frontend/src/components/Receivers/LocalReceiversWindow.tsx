import { useState } from "react";
import FloatingPanel, { makePanelGeom } from "../Layout/FloatingPanel";
import SubTabs from "../common/SubTabs";
import LocalReceiversPanel from "./LocalReceiversPanel";
import { useCatalog } from "../../i18n/catalog";
import { P6C_MISC } from "../../i18n/catalogs/p6cMisc";
const geom = makePanelGeom(500, 620, 54);
export default function LocalReceiversWindow({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<"adsb" | "ais">("adsb");
  const tx = useCatalog(P6C_MISC, "p6cMisc");
  return <FloatingPanel title={tx("localReceiverTitle")} ariaLabel={tx("localReceiverAria")} geom={geom} minW={360} minH={320} onClose={onClose}>
    {() => <><SubTabs tabs={[["adsb", tx("localReceiverAdsb")], ["ais", tx("localReceiverAis")]] as const} value={kind} onChange={setKind} /><LocalReceiversPanel key={kind} kind={kind} /></>}
  </FloatingPanel>;
}
