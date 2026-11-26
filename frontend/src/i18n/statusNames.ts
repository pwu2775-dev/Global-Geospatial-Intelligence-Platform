import { fill, textOf } from "./catalog";
import { SERVICE_NAME_TEXT, serviceName } from "./catalogs/serviceNames";
import { STATUS_SOURCE_ERRORS, STATUS_SOURCE_NAMES } from "./catalogs/statusSources";
import type { Trio } from "./catalog";
import type { Language } from "./types";
import type { Svc } from "../utils/statusCategories";

/**
 * 后端 /status/services 目前只回中文基准名（没有 id / label_id），
 * 所以这里用「中文基准名 → 信源 id」的反查表把它接回三语目录。
 *
 * 这是对已知枚举集合的精确匹配（键就是 catalogs/serviceNames 里登记的 zh-CN 文案），
 * 不是对任意中文做模糊匹配；查不到就原样显示后端字符串。
 */
const SERVICE_ID_BY_ZH_NAME: Record<string, string> = Object.fromEntries(
  Object.entries(SERVICE_NAME_TEXT as Record<string, Trio>).map(([id, row]) => [row["zh-CN"], id]),
);

/** 去掉空白后比较，避免后端与目录之间多一个空格就匹配不上。 */
const squash = (s: string): string => s.replace(/\s+/g, "");

const SERVICE_ID_BY_SQUASHED_ZH_NAME: Record<string, string> = Object.fromEntries(
  Object.entries(SERVICE_ID_BY_ZH_NAME).map(([zh, id]) => [squash(zh), id]),
);

/** 从后端返回的中文基准名找回稳定 id（找不到返回 undefined）。 */
export function serviceIdFromName(name: string | undefined | null): string | undefined {
  if (!name) return undefined;
  const direct = SERVICE_ID_BY_ZH_NAME[name] ?? SERVICE_ID_BY_SQUASHED_ZH_NAME[squash(name)];
  if (direct) return direct;
  // 本地接收站显示名带后缀（「本地 ADS-B · <站名> [<id>]」），按前缀匹配回 id
  const squashed = squash(name);
  for (const [zh, id] of Object.entries(SERVICE_ID_BY_SQUASHED_ZH_NAME)) {
    if (squashed.startsWith(zh)) return id;
  }
  return undefined;
}

export function statusSourceName(service: Svc, language: Language): string {
  const id = service.label_id ?? service.id ?? serviceIdFromName(service.name);
  if (language === "zh-CN" || !id) return service.name;
  const row = STATUS_SOURCE_NAMES[id];
  if (row) return fill(textOf(language, row, "statusSource", id, service.name), service.label_values ?? {});
  // 目录里没有该 id 时，用信源名称表兜底（同一批 id 的两张表，缺一条不至于掉回中文）
  return serviceName(id, language) ?? service.name;
}

export function statusSourceError(service: Svc, language: Language): string | undefined {
  const id = service.error_code;
  return id ? textOf(language, STATUS_SOURCE_ERRORS[id], "statusSourceError", id, service.error) : service.error;
}
