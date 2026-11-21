/** 航空页：实时航班 / 全球通行量 / 机场检索 / 航空气象（含雷击对机场的影响、空间天气）/ 事故检索。"实时航班"沿用原有的视野内航班列表与空管（由 Sidebar 传入）。 */

import { useState, type ReactNode } from "react";
import SubTabs from "../common/SubTabs";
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
const VIEWS: readonly [View, string][] = [["live", "实时"], ["local", "本地 SDR"], ["traffic", "通行量"], ["airports", "机场"], ["navaids", "导航设施"], ["weather", "气象"], ["accidents", "事故"]];

export default function AviationPanel({ live }: { live: ReactNode }) {
  const [view, setView] = useState<View>("live");
  return (
    <div>
      <SubTabs tabs={VIEWS} value={view} onChange={setView} />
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
