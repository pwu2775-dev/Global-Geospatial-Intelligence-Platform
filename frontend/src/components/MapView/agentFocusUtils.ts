import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_SMALL } from "../../i18n/catalogs/p6aMapSmall";

export type AgentFocus = {
  bbox?: [number, number, number, number];
  center?: [number, number];
  zoom?: number;
  layers?: string[];
  annotations?: unknown;
  note?: string;
  token_name?: string;
  trust?: "agent_generated";
  receivedAt?: number;
};

export type AgentFocusLayers = {
  points: GeoJSON.FeatureCollection;
  lines: GeoJSON.FeatureCollection;
  polygons: GeoJSON.FeatureCollection;
};

const emptyCollection = (): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features: [] });

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_SMALL[id], "p6aMapSmall", id);
  return v ? fill(s, v) : s;
};

function isFiniteCoordinate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPosition(value: unknown): value is [number, number] {
  return Array.isArray(value)
    && value.length === 2
    && isFiniteCoordinate(value[0])
    && isFiniteCoordinate(value[1])
    && value[0] >= -180 && value[0] <= 180
    && value[1] >= -90 && value[1] <= 90;
}

function isLine(value: unknown): value is [number, number][] {
  return Array.isArray(value) && value.length >= 2 && value.every(isPosition);
}

function isPolygon(value: unknown): value is [number, number][][] {
  return Array.isArray(value)
    && value.length > 0
    && value.every((ring) => Array.isArray(ring) && ring.length >= 4 && ring.every(isPosition));
}

function isFeature(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && (value as { type?: unknown }).type === "Feature";
}

/**
 * 防御性分流服务端的 GeoJSON。后端会校验输入，但恢复的 Redis 状态与实时消息仍要
 * 被当作不可信数据处理：单个坏要素只被跳过，不能影响其它 Agent 标注。
 */
export function splitAgentAnnotations(annotations: unknown): AgentFocusLayers {
  const result: AgentFocusLayers = {
    points: emptyCollection(),
    lines: emptyCollection(),
    polygons: emptyCollection(),
  };
  if (typeof annotations !== "object" || annotations === null) return result;
  const collection = annotations as { type?: unknown; features?: unknown };
  if (collection.type !== "FeatureCollection" || !Array.isArray(collection.features)) return result;

  for (const candidate of collection.features) {
    if (!isFeature(candidate) || typeof candidate.geometry !== "object" || candidate.geometry === null) continue;
    const geometry = candidate.geometry as { type?: unknown; coordinates?: unknown };
    const properties = typeof candidate.properties === "object" && candidate.properties !== null
      ? candidate.properties as Record<string, unknown>
      : {};

    if (geometry.type === "Point" && isPosition(geometry.coordinates)) {
      result.points.features.push({ type: "Feature", geometry: { type: "Point", coordinates: geometry.coordinates }, properties });
    } else if (geometry.type === "LineString" && isLine(geometry.coordinates)) {
      result.lines.features.push({ type: "Feature", geometry: { type: "LineString", coordinates: geometry.coordinates }, properties });
    } else if (geometry.type === "Polygon" && isPolygon(geometry.coordinates)) {
      result.polygons.features.push({ type: "Feature", geometry: { type: "Polygon", coordinates: geometry.coordinates }, properties });
    }
  }
  return result;
}

/**
 * 解析 `/ws/mcp/focus` 推来的一帧，返回聚焦对象；不是聚焦帧时返回 `undefined`。
 *
 * **两种形状都要认**：HTTP `GET /mcp/focus` 返回的是 `{focus: {...}}` 包装，
 * 而 Redis 频道上 `PUBLISH` 的是**裸的聚焦对象**。前端原先只认带 `focus` 键的那种，
 * 于是推送即使送达也被整帧丢弃——表现为"Agent 推了新聚焦，地图纹丝不动"，
 * 且没有任何报错。实测正是这样暴露的。
 *
 * 返回 `null` 表示"聚焦已被清空"，与 `undefined`（这帧不是聚焦）语义不同。
 */
export function readFocusMessage(raw: string): AgentFocus | null | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null) return undefined;
  const value = parsed as Record<string, unknown>;
  if ("focus" in value) {
    const focus = value.focus;
    return typeof focus === "object" && focus !== null ? (focus as AgentFocus) : null;
  }
  // 控制帧（如首包 {"type":"connected"}）不是聚焦数据。
  if (typeof value.type === "string" && !("bbox" in value) && !("center" in value)) return undefined;
  if ("bbox" in value || "center" in value || "annotations" in value) return value as AgentFocus;
  return undefined;
}

export function focusUnavailableMessage(available: boolean | null, message?: string): string | null {
  if (available !== false) return null;
  return message || tx("agentFocusUnavailable");
}

export function shouldAutoFollow(autoFollow: boolean, focus: Pick<AgentFocus, "bbox" | "center"> | null): boolean {
  return autoFollow && !!focus && (Array.isArray(focus.bbox) || Array.isArray(focus.center));
}
