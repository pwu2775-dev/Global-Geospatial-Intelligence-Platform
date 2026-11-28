/**
 * 底图与视图页的底图列表条目。
 *
 * 需要密钥但未配置的底图也要列出来（灰色、不可选，点击提示去「密钥」面板填写），
 * 让用户知道还有哪些底图可用、差什么。原先没有 MapTiler 密钥时这些底图直接从目录里消失。
 *
 *  - MapTiler 系列：前端客户端密钥（hasAnyMaptilerKey）决定。注意 MapTiler Streets 沿用 carto-* 作 id，
 *    无密钥时同名 id 已被免密钥的 CARTO 占用，锁定项的列表 key 加 "maptiler:" 前缀避免重名。
 *  - 天地图 / Bing：后端代理，密钥在服务端，用 /keys/status 的 configured 判断；状态未知时不锁。
 */
import { basemapCatalog, type BasemapOption } from "./basemapCatalog";

export interface BasemapEntry {
  /** 列表渲染 key（锁定的 MapTiler Streets 带前缀，避免与 CARTO 同 id） */
  key: string;
  option: BasemapOption;
  locked?: { keyName: string };
}

/** 服务端密钥底图 → /keys/status 里的 source id 与提示里的密钥名 */
const SERVER_KEYED: Record<string, { source: string; keyName: string }> = {
  "bing-satellite": { source: "bing_maps", keyName: "BING_MAPS_API_KEY" },
  "tianditu-satellite": { source: "tianditu", keyName: "TIANDITU_API_KEY" },
};

export const MAPTILER_KEY_NAME = "MapTiler 客户端密钥";

const STREETS = ["carto-dark", "carto-positron", "carto-voyager"];
const EXTRA = ["maptiler-satellite", "maptiler-terrain"];

export function basemapEntries(hasMaptilerKey: boolean, serverConfigured: Record<string, boolean>): BasemapEntry[] {
  const lockServer = (o: BasemapOption): BasemapEntry => {
    const s = SERVER_KEYED[o.id];
    return s && serverConfigured[s.source] === false
      ? { key: o.id, option: o, locked: { keyName: s.keyName } }
      : { key: o.id, option: o };
  };
  const list = basemapCatalog(hasMaptilerKey).map(lockServer);
  if (hasMaptilerKey) return list;

  const keyed = basemapCatalog(true);
  const pick = (id: string) => keyed.find((o) => o.id === id)!;
  const locked = (id: string, prefix = ""): BasemapEntry => ({ key: prefix + id, option: pick(id), locked: { keyName: MAPTILER_KEY_NAME } });

  const after = (anchorId: string, entries: BasemapEntry[]) => {
    const i = list.findIndex((e) => e.key === anchorId);
    list.splice(i >= 0 ? i + 1 : list.length, 0, ...entries);
  };
  after("carto-voyager", STREETS.map((id) => locked(id, "maptiler:")));
  after("satellite-global-hd", EXTRA.map((id) => locked(id)));
  return list;
}
