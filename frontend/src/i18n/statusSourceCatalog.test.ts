import { expect, it } from "vitest";
import { incompleteIds } from "./catalog";
import { STATUS_SOURCE_ERRORS, STATUS_SOURCE_NAMES } from "./catalogs/statusSources";
import { statusSourceError, statusSourceName } from "./statusNames";

it("uses stable source and error IDs and preserves receiver names as user data", () => {
  expect(incompleteIds(STATUS_SOURCE_NAMES)).toEqual([]);
  expect(incompleteIds(STATUS_SOURCE_ERRORS)).toEqual([]);
  const source = { id: "nasa-donki", name: "NASA DONKI 太阳事件", category: "space", status: "unknown", http: null, latency_ms: null } as const;
  expect(statusSourceName(source, "zh-CN")).toBe(source.name);
  expect(statusSourceName({ ...source, name: "updated raw name" }, "en")).toBe("NASA DONKI solar events");
  expect(statusSourceName(source, "ja")).toBe("NASA DONKI 太陽イベント");
  expect(statusSourceName({ ...source, label_id: "local-ais", label_values: { name: "用户站", id: "a" } }, "en")).toBe("Local AIS · 用户站 [a]");
  expect(statusSourceError({ ...source, error_code: "unconfigured", error: "未配置" }, "en")).toBe("Not configured");
});
