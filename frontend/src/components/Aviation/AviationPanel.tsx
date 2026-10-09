/** 航空页：实时航班 / 全球通行量 / 机场检索 / 事故检索。"实时航班"沿用原有的视野内航班列表与空管（由 Sidebar 传入）。 */

import { useState, type ReactNode } from "react";
import SubTabs from "../common/SubTabs";
import AccidentSearchView from "../common/AccidentSearchView";
import GlobalTrafficView from "./GlobalTrafficView";
import AirportSearchView from "./AirportSearchView";
import LocalReceiversPanel from "../Receivers/LocalReceiversPanel";

type View = "live" | "traffic" | "airports" | "accidents" | "local";
const VIEWS: readonly [View, string][] = [["live", "实时"], ["local", "本地 SDR"], ["traffic", "通行量"], ["airports", "机场"], ["accidents", "事故"]];

export default function AviationPanel({ live }: { live: ReactNode }) {
  const [view, setView] = useState<View>("live");
  return (
    <div>
      <SubTabs tabs={VIEWS} value={view} onChange={setView} />
      {view === "live" && live}
      {view === "local" && <LocalReceiversPanel kind="adsb" />}
      {view === "traffic" && <GlobalTrafficView />}
      {view === "airports" && <AirportSearchView />}
      {view === "accidents" && <AccidentSearchView kind="aviation" />}
    </div>
  );
}
