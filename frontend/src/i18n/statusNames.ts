import { fill, textOf } from "./catalog";
import { STATUS_SOURCE_ERRORS, STATUS_SOURCE_NAMES } from "./catalogs/statusSources";
import type { Language } from "./types";
import type { Svc } from "../utils/statusCategories";

export function statusSourceName(service: Svc, language: Language): string {
  const id = service.label_id ?? service.id;
  if (language === "zh-CN" || !id) return service.name;
  return fill(textOf(language, STATUS_SOURCE_NAMES[id], "statusSource", id, service.name), service.label_values ?? {});
}

export function statusSourceError(service: Svc, language: Language): string | undefined {
  const id = service.error_code;
  return id ? textOf(language, STATUS_SOURCE_ERRORS[id], "statusSourceError", id, service.error) : service.error;
}
