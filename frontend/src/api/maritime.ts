/** 海事页的数据接口：PortWatch(IMF) 港口在港船舶与海运要冲日过船量（后端缓存 12h，这里再按会话缓存一份）。 */

import apiClient from "./client";
import { parsePortRows, type ChokepointRow, type PortRow } from "../utils/maritimeStats";

export interface ChokepointData { date: string | null; rows: ChokepointRow[] }

let portsP: Promise<PortRow[]> | null = null;
let chokeP: Promise<ChokepointData> | null = null;

/** 失败时清掉缓存的 Promise，下次进入页面可以重试，而不是永远拿着一个已失败的结果。 */
export function loadPorts(): Promise<PortRow[]> {
  if (!portsP) {
    portsP = apiClient.get<GeoJSON.FeatureCollection>("/transport/ports/activity", { timeout: 120000 })
      .then((r) => parsePortRows(r.data.features || []))
      .catch((e) => { portsP = null; throw e; });
  }
  return portsP;
}

export function loadChokepoints(): Promise<ChokepointData> {
  if (!chokeP) {
    chokeP = apiClient.get<{ date: string | null; chokepoints: ChokepointRow[] }>("/transport/chokepoints/daily", { timeout: 60000 })
      .then((r) => ({ date: r.data.date, rows: r.data.chokepoints || [] }))
      .catch((e) => { chokeP = null; throw e; });
  }
  return chokeP;
}

export function _resetMaritimeCache() { portsP = null; chokeP = null; }
