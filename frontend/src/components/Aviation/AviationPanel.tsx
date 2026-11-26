/** 航空页：实时航班 / 全球通行量 / 机场检索 / 航空气象（含雷击对机场的影响、空间天气）/ 事故检索。"实时航班"沿用原有的视野内航班列表与空管（由 Sidebar 传入）。 */

import { useState, type ReactNode } from "react";
import SubTabs from "../common/SubTabs";
import { useCatalog } from "../../i18n/catalog";
import { TRANSPORT_NAV_TEXT } from "../../i18n/catalogs/transportNav";
import AccidentSearchView from "../common/AccidentSearchView";
import GlobalTrafficView from "./GlobalTrafficView";
import EurocontrolSection from "./EurocontrolSection";
import EurostatAviationSection from "./EurostatAviationSection";
import AirportSearchView from "./AirportSearchView";
import LocalReceiversPanel from "../Receivers/LocalReceiversPanel";
import AviationWeatherSection from "../Analysis/AviationWeatherSection";
import AviationLightningSection from "./AviationLightningSection";
import SpaceWeatherCard from "./SpaceWeatherCard";
import NavaidsView from "./NavaidsView";
import TransportSourceExtensions from "../common/TransportSourceExtensions";

type View = "live" | "traffic" | "airports" | "weather" | "accidents" | "local" | "navaids";
const VIEWS: readonly View[] = ["live","local","traffic","airports","navaids","weather","accidents"];

export default function AviationPanel({ live }: { live: ReactNode }) {
  const [view, setView] = useState<View>("live");
  const t = useCatalog(TRANSPORT_NAV_TEXT, "transportNav");
  return (
    <div>
      <SubTabs tabs={VIEWS.map((id) => [id, t(id === "local" ? "local.adsb" : id)])} value={view} onChange={setView} />
      {view === "live" && live}
      {view === "local" && <LocalReceiversPanel kind="adsb" />}
      {view === "traffic" && <><GlobalTrafficView /><EurocontrolSection /><EurostatAviationSection /><TransportSourceExtensions mode="airport" /></>}
      {view === "navaids" && <NavaidsView />}
      {view === "airports" && <AirportSearchView />}
      {view === "weather" && <><AviationWeatherSection variant="view" /><AviationLightningSection /><SpaceWeatherCard /></>}
      {view === "accidents" && <AccidentSearchView kind="aviation" />}
    </div>
  );
}
