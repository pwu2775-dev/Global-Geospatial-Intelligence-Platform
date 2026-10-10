/** 航空页：实时航班 / 全球通行量 / 机场检索 / 航空气象 / 事故检索。"实时航班"沿用原有的视野内航班列表与空管（由 Sidebar 传入）。 */

import { useState, type ReactNode } from "react";
import SubTabs from "../common/SubTabs";
import AccidentSearchView from "../common/AccidentSearchView";
import GlobalTrafficView from "./GlobalTrafficView";
import EurocontrolSection from "./EurocontrolSection";
import EurostatAviationSection from "./EurostatAviationSection";
import AirportSearchView from "./AirportSearchView";
import LocalReceiversPanel from "../Receivers/LocalReceiversPanel";
import AviationWeatherSection from "../Analysis/AviationWeatherSection";

type View = "live" | "traffic" | "airports" | "weather" | "accidents" | "local";
const VIEWS: readonly [View, string][] = [["live", "实时"], ["local", "本地 SDR"], ["traffic", "通行量"], ["airports", "机场"], ["weather", "气象"], ["accidents", "事故"]];

export default function AviationPanel({ live }: { live: ReactNode }) {
  const [view, setView] = useState<View>("live");
  return (
    <div>
      <SubTabs tabs={VIEWS} value={view} onChange={setView} />
      {view === "live" && live}
      {view === "local" && <LocalReceiversPanel kind="adsb" />}
      {view === "traffic" && <><GlobalTrafficView /><EurocontrolSection /><EurostatAviationSection /></>}
      {view === "airports" && <AirportSearchView />}
      {view === "weather" && <AviationWeatherSection variant="view" />}
      {view === "accidents" && <AccidentSearchView kind="aviation" />}
    </div>
  );
}
