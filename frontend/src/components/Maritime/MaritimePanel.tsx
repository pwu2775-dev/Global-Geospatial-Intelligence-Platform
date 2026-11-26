/** 海事页：实时船舶 / 全球概览 / 海运要冲 / 港口检索 / 事故检索。"实时船舶"沿用原有的在线船舶统计（由 Sidebar 传入）。 */

import { useState, type ReactNode } from "react";
import SubTabs from "../common/SubTabs";
import { useCatalog } from "../../i18n/catalog";
import { TRANSPORT_NAV_TEXT } from "../../i18n/catalogs/transportNav";
import AccidentSearchView from "../common/AccidentSearchView";
import MacroView from "./MacroView";
import ChokepointView from "./ChokepointView";
import PortSearchView from "./PortSearchView";
import LocodeSearch from "./LocodeSearch";
import MaritimeStatsSection from "./MaritimeStatsSection";
import LocalReceiversPanel from "../Receivers/LocalReceiversPanel";
import FinnishAisView from "./FinnishAisView";
import BuoysView from "./BuoysView";
import ArgoView from "./ArgoView";

type View = "live" | "macro" | "choke" | "ports" | "stats" | "accidents" | "local" | "fi" | "buoys" | "argo";
const VIEWS: readonly View[] = ["live","local","fi","buoys","argo","macro","choke","ports","stats","accidents"];

export default function MaritimePanel({ live }: { live: ReactNode }) {
  const [view, setView] = useState<View>("live");
  const t = useCatalog(TRANSPORT_NAV_TEXT, "transportNav");
  return (
    <div>
      <SubTabs tabs={VIEWS.map((id) => [id, t(id === "local" ? "local.ais" : id)])} value={view} onChange={setView} />
      {view === "live" && live}
      {view === "local" && <LocalReceiversPanel kind="ais" />}
      {view === "fi" && <FinnishAisView />}
      {view === "buoys" && <BuoysView />}
      {view === "argo" && <ArgoView />}
      {view === "macro" && <MacroView />}
      {view === "choke" && <ChokepointView />}
      {view === "ports" && <><PortSearchView /><LocodeSearch /></>}
      {view === "stats" && <MaritimeStatsSection />}
      {view === "accidents" && <AccidentSearchView kind="maritime" />}
    </div>
  );
}
