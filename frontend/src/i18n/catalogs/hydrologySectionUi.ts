import type { Trio } from "../catalog";

const r = (zh: string, en: string, ja: string): Trio => ({ "zh-CN": zh, en, ja });

export const HYDROLOGY_SECTION_TEXT: Record<string, Trio> = {
  querying: r("查询中…", "Querying…", "検索中…"),
  locateOnMap: r("在地图上定位", "Locate on map", "地図上に位置を表示"),
  noCoordinates: r("无坐标", "No coordinates", "座標なし"),
  messageHucSuchAs02070010: r("HUC，如 02070010", "HUC, such as 02070010", "HUC、例えば 02070010"),
  checkSite: r("查站点中…", "Checking site...", "サイトを確認中…"),
  checkSiteButton: r("查站点", "Check Site", "サイトを確認"),
  noSiteFound: r("该分区未查到站点。", "No sites found in this partition.", "この分区にはサイトがありません。"),
  clickToEnterQuery: r("点击填入查询框", "Click to enter query", "クエリを入力するにはクリック"),
  messageUsgsNationalWaterInformationSystemNwis: r("USGS National Water Information System（NWIS）· 美国地质调查局", "USGS National Water Information System (NWIS) · United States Geological Survey", "USGS National Water Information System（NWIS）・アメリカ合衆国地質調査局"),
};
