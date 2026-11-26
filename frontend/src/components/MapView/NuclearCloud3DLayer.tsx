/**
 * 核爆云真实高度线框——原生 MapLibre WebGL2 custom layer。
 *
 * 几何来自 utils/nuclearSim.buildCloudWireframe，所有顶点都是 [lon,lat,绝对海拔米]；
 * 着色器复用 MapLibre v5 注入的 projectTileFor3D，所以平面地图和三维地球都按
 * 真实米制高度投影，globe 下沿球心→爆心径向抬升，不会随俯仰/旋转漂移。
 *
 * 当前 MapLibre 版本没有带海拔的 symbol，因此“爆云顶 · 估算 xx km”使用原生
 * symbol 固定在爆心旁并以 ↑ 关联竖线；不使用 DOM project() 覆盖层。
 */

import { useCallback, useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { useMap } from "./MapView";
import { useSimulationStore } from "../../store/simulationStore";
import { useReconcile } from "../../hooks/useReconcile";
import { buildCloudWireframe, type CloudWireframe } from "../../utils/nuclearSim";
import {
  bindAttr, compileGlobeProgram, hexToRGB01, lngLatToMercXY, setProjectionUniforms,
} from "../../utils/globeProjection";
import { textOf, fill } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_MAP_SMALL } from "../../i18n/catalogs/p6aMapSmall";

const LAYER = "ggip-nuke-cloud-3d";
const LABEL_SRC = "ggip-nuke-cloud-label";
const LABEL_LAYER = "ggip-nuke-cloud-label";

const tx = (id: string, v?: Record<string, string | number>) => {
  const s = textOf(currentLanguage(), P6A_MAP_SMALL[id], "p6aMapSmall", id);
  return v ? fill(s, v) : s;
};

const LINE_VS = `
in vec2 a_pos; in float a_elev; in vec3 a_color; in float a_alpha;
uniform float u_pitch_alpha;
out vec4 v_color;
void main() {
  gl_Position = projectTileFor3D(a_pos, a_elev);
  v_color = vec4(a_color, a_alpha * u_pitch_alpha);
}`;
const LINE_FS = `
in vec4 v_color; out vec4 fragColor;
void main() { fragColor = v_color; }`;

interface CloudGpuState {
  pos: WebGLBuffer | null;
  elev: WebGLBuffer | null;
  color: WebGLBuffer | null;
  alpha: WebGLBuffer | null;
  count: number;
  source: CloudWireframe | null;
  programs: Map<string, WebGLProgram | null>;
}

function segmentStyle(kind: string): { color: string; alpha: number } {
  if (kind === "stem-center") return { color: "#ffe8bd", alpha: 0.92 };
  if (kind === "height-tick") return { color: "#fff3d8", alpha: 0.88 };
  if (kind === "cap-ring") return { color: "#f3c98b", alpha: 0.82 };
  if (kind === "cap-rib") return { color: "#d99a58", alpha: 0.55 };
  return { color: "#d98a45", alpha: 0.68 };
}

function pitchAlpha(pitch: number): number {
  if (pitch <= 10) return 0.15;
  if (pitch >= 35) return 1;
  return 0.15 + ((pitch - 10) / 25) * 0.85;
}

function buildLayer(getWireframe: () => CloudWireframe | null, getPitch: () => number): maplibregl.CustomLayerInterface {
  const state: CloudGpuState = {
    pos: null, elev: null, color: null, alpha: null,
    count: 0, source: null, programs: new Map(),
  };

  const upload = (gl: WebGL2RenderingContext, buffer: WebGLBuffer, data: Float32Array) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  };

  const rebuild = (gl: WebGL2RenderingContext, wireframe: CloudWireframe | null) => {
    state.source = wireframe;
    const segments = wireframe?.segments ?? [];
    state.count = segments.length * 2;
    const pos = new Float32Array(state.count * 2);
    const elev = new Float32Array(state.count);
    const color = new Float32Array(state.count * 3);
    const alpha = new Float32Array(state.count);
    let i = 0;
    for (const segment of segments) {
      const style = segmentStyle(segment.kind);
      const [r, g, b] = hexToRGB01(style.color);
      for (const p of [segment.from, segment.to]) {
        const [mx, my] = lngLatToMercXY(p[0], p[1]);
        pos[i * 2] = mx; pos[i * 2 + 1] = my;
        elev[i] = p[2];
        color[i * 3] = r; color[i * 3 + 1] = g; color[i * 3 + 2] = b;
        alpha[i] = style.alpha;
        i++;
      }
    }
    upload(gl, state.pos!, pos); upload(gl, state.elev!, elev);
    upload(gl, state.color!, color); upload(gl, state.alpha!, alpha);
  };

  return {
    id: LAYER,
    type: "custom",
    renderingMode: "3d",

    onAdd(_map, context) {
      const gl = context as WebGL2RenderingContext;
      state.pos = gl.createBuffer(); state.elev = gl.createBuffer();
      state.color = gl.createBuffer(); state.alpha = gl.createBuffer();
      rebuild(gl, getWireframe());
    },

    render(context, options) {
      const gl = context as WebGL2RenderingContext;
      const wireframe = getWireframe();
      if (wireframe !== state.source) rebuild(gl, wireframe);
      if (!state.count) return;

      const key: string = options.shaderData?.variantName ?? "default";
      if (!state.programs.has(key)) {
        state.programs.set(key, compileGlobeProgram(
          gl,
          options.shaderData?.vertexShaderPrelude ?? "",
          options.shaderData?.define ?? "",
          LINE_VS, LINE_FS, "nuclear-cloud-3d",
        ));
      }
      const program = state.programs.get(key);
      if (!program) return;

      // 保存并恢复会影响 MapLibre 后续 pass 的 GL 状态；星空图层曾因状态泄漏导致
      // 球体“透光”，所以这里不能依赖 MapLibre 恰好替我们重置。
      const hadDepth = gl.isEnabled(gl.DEPTH_TEST);
      const hadBlend = gl.isEnabled(gl.BLEND);
      const oldDepthMask = gl.getParameter(gl.DEPTH_WRITEMASK) as boolean;
      const oldLineWidth = gl.getParameter(gl.LINE_WIDTH) as number;

      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.lineWidth(1.5);
      gl.useProgram(program);
      setProjectionUniforms(gl, program, options.defaultProjectionData);
      const uAlpha = gl.getUniformLocation(program, "u_pitch_alpha");
      if (uAlpha) gl.uniform1f(uAlpha, pitchAlpha(getPitch()));
      bindAttr(gl, program, state.pos!, "a_pos", 2);
      bindAttr(gl, program, state.elev!, "a_elev", 1);
      bindAttr(gl, program, state.color!, "a_color", 3);
      bindAttr(gl, program, state.alpha!, "a_alpha", 1);
      gl.drawArrays(gl.LINES, 0, state.count);

      gl.depthMask(oldDepthMask);
      gl.lineWidth(oldLineWidth);
      if (!hadDepth) gl.disable(gl.DEPTH_TEST);
      if (!hadBlend) gl.disable(gl.BLEND);
    },

    onRemove(_map, context) {
      const gl = context as WebGL2RenderingContext;
      for (const program of state.programs.values()) if (program) gl.deleteProgram(program);
      state.programs.clear();
      for (const buffer of [state.pos, state.elev, state.color, state.alpha]) if (buffer) gl.deleteBuffer(buffer);
      state.pos = state.elev = state.color = state.alpha = null;
      state.count = 0; state.source = null;
    },
  };
}

export default function NuclearCloud3DLayer() {
  const map = useMap();
  const result = useSimulationStore((s) => s.result);
  const show = useSimulationStore((s) => s.showCloudHeight);
  const wireframeRef = useRef<CloudWireframe | null>(null);

  useEffect(() => {
    if (!result?.summary.cloud || !show) {
      wireframeRef.current = null;
    } else {
      const g = result.meta.ground_zero;
      wireframeRef.current = buildCloudWireframe(
        g.lat, g.lon, result.meta.elevation_m ?? 0, result.summary.cloud,
      );
    }
    map?.triggerRepaint();
  }, [map, result, show]);

  const remove = useCallback(() => {
    if (!map) return;
    if (map.getLayer(LABEL_LAYER)) map.removeLayer(LABEL_LAYER);
    if (map.getSource(LABEL_SRC)) map.removeSource(LABEL_SRC);
    if (map.getLayer(LAYER)) map.removeLayer(LAYER);
  }, [map]);

  const reconcile = useCallback(() => {
    if (!map) return;
    if (!show || !result?.summary.cloud) { remove(); return; }
    // 不以 isStyleLoaded() 作门；样式真未就绪就捕获失败，等待下一轮 reconcile。
    try {
      if (!map.getLayer(LAYER)) {
        map.addLayer(buildLayer(() => wireframeRef.current, () => map.getPitch()));
      }
      if (!map.getSource(LABEL_SRC)) {
        const cloud = result.summary.cloud;
        map.addSource(LABEL_SRC, { type: "geojson", data: {
          type: "FeatureCollection",
          features: [{
            type: "Feature",
            geometry: { type: "Point", coordinates: [result.meta.ground_zero.lon, result.meta.ground_zero.lat] },
            properties: { label: tx("nuclearCloudTopLabel", { height: formatCloudHeight(cloud.cloud_top_m) }) },
          }],
        } });
        map.addLayer({
          id: LABEL_LAYER, type: "symbol", source: LABEL_SRC, minzoom: 7,
          layout: {
            "text-field": ["get", "label"], "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
            "text-size": 11, "text-anchor": "bottom-left", "text-offset": [0.8, -1.0],
            "text-allow-overlap": false,
          },
          paint: {
            "text-color": "#ffe8bd", "text-halo-color": "rgba(5,8,10,0.96)",
            "text-halo-width": 1.5, "text-halo-blur": 0.35,
          },
        });
      }
    } catch { /* 样式尚未就绪：下一次 styledata/idle 重试 */ }
  }, [map, show, result, remove]);

  useReconcile(map, reconcile);

  // 同一位置换当量时 label source 已存在，直接更新，不必重建图层。
  useEffect(() => {
    if (!map || !show || !result?.summary.cloud) return;
    reconcile();
    const source = map.getSource(LABEL_SRC) as maplibregl.GeoJSONSource | undefined;
    source?.setData({
      type: "FeatureCollection",
      features: [{
        type: "Feature",
        geometry: { type: "Point", coordinates: [result.meta.ground_zero.lon, result.meta.ground_zero.lat] },
        properties: { label: tx("nuclearCloudTopLabel", { height: formatCloudHeight(result.summary.cloud.cloud_top_m) }) },
      }],
    });
  }, [map, show, result, reconcile]);

  useEffect(() => remove, [remove]);
  return null;
}

function formatCloudHeight(meters: number): string {
  return meters >= 10_000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters).toLocaleString("zh-CN")} m`;
}
