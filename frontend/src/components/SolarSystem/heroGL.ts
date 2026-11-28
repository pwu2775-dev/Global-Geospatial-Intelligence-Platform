/**
 * 目录页阿波罗一幕的实体渲染：把官方模型的三角网画成「深色实体 + 亮色棱线」，靠深度缓冲做隐藏线消除，
 * 像 NASA Eyes 里航天器那种实心的全息感；线框互相穿透的杂乱感就是这么消掉的。
 * WebGL2 画到离屏画布，再由调用方 drawImage 合成到目录页的 2D 画布上（方便叠辉光）。
 * 投影公式与 heroScenes.ts 里的 projectWire 完全一致（相机基 + 枢轴 + 缩放 + 透视）。
 */
import type { Basis, V3 } from "./heroScenes";

export interface SolidMesh { positions: Float32Array; indices: Uint32Array; normals: Float32Array | null }
export interface LineSet { positions: Float32Array; color: [number, number, number, number] }
export interface GLScene { meshes: SolidMesh[]; lines: LineSet[]; damage: Float32Array }
export interface GLPlacement { basis: Basis; pivot: V3; size: number; depth: number; cx: number; cy: number; focal: number; w: number; h: number }

/** 面积加权的顶点法线（扫描得来的指令舱表面用平滑着色，棱角分明的零件用逐面平着色）。 */
export function smoothNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const n = new Float32Array(positions.length);
  for (let f = 0; f + 2 < indices.length; f += 3) {
    const a = indices[f] * 3, b = indices[f + 1] * 3, c = indices[f + 2] * 3;
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const i of [a, b, c]) { n[i] += nx; n[i + 1] += ny; n[i + 2] += nz; }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
  }
  return n;
}

const VERT = `#version 300 es
in vec3 aPos; in vec3 aN;
uniform vec3 uRx, uRy, uRz, uPivot;
uniform float uSize, uDepth, uFocal, uCx, uCy, uW, uH, uNear, uFar;
out vec3 vCam; out vec3 vN;
void main() {
  vec3 m = (aPos - uPivot) * uSize;
  vec3 cam = vec3(dot(m, uRx), dot(m, uRy), dot(m, uRz));
  vN = vec3(dot(aN, uRx), dot(aN, uRy), dot(aN, uRz));
  vCam = cam;
  float W = cam.z + uDepth;
  float k = uFocal / W;
  float nx = (uCx + cam.x * k) / uW * 2.0 - 1.0;
  float ny = 1.0 - (uCy - cam.y * k) / uH * 2.0;
  float zc = (uFar + uNear) / (uFar - uNear) * W - 2.0 * uFar * uNear / (uFar - uNear);
  gl_Position = vec4(nx * W, ny * W, zc, W);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec3 vCam; in vec3 vN;
uniform int uMode;      // 0 逐面平着色  1 平滑  2 线
uniform vec4 uColor;
uniform vec3 uLight;
uniform vec3 uEye;
out vec4 o;
void main() {
  if (uMode == 2) { o = vec4(uColor.rgb * uColor.a, uColor.a); return; }
  vec3 N = uMode == 1 ? normalize(vN) : normalize(cross(dFdx(vCam), dFdy(vCam)));
  vec3 V = normalize(uEye - vCam);
  if (dot(N, V) < 0.0) N = -N;
  float d = max(dot(N, uLight), 0.0);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.4);
  vec3 c = vec3(0.028, 0.045, 0.075) + vec3(0.30, 0.42, 0.58) * d * 0.85 + vec3(0.22, 0.38, 0.58) * rim * 0.32;
  o = vec4(c, 1.0);
}`;

interface Gpu { vao: WebGLVertexArrayObject; count: number; kind: "mesh" | "lines"; smooth: boolean; color: [number, number, number, number]; damage?: boolean }

export class SolidRenderer {
  readonly canvas = document.createElement("canvas");
  private gl: WebGL2RenderingContext | null;
  private prog: WebGLProgram | null = null;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private built = new WeakMap<GLScene, Gpu[]>();

  constructor() {
    this.gl = this.canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: false });
    if (this.gl) this.prog = this.compile(this.gl);
  }

  get ok() { return !!this.gl && !!this.prog; }

  private compile(gl: WebGL2RenderingContext): WebGLProgram | null {
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn("hero shader:", gl.getShaderInfoLog(s)); return null; }
      return s;
    };
    const vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return null;
    const p = gl.createProgram()!;
    gl.attachShader(p, vs); gl.attachShader(p, fs);
    gl.bindAttribLocation(p, 0, "aPos"); gl.bindAttribLocation(p, 1, "aN");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn("hero program:", gl.getProgramInfoLog(p)); return null; }
    for (const name of ["uRx", "uRy", "uRz", "uPivot", "uSize", "uDepth", "uFocal", "uCx", "uCy", "uW", "uH", "uNear", "uFar", "uMode", "uColor", "uLight", "uEye"]) this.loc[name] = gl.getUniformLocation(p, name);
    return p;
  }

  private upload(gl: WebGL2RenderingContext, scene: GLScene): Gpu[] {
    const out: Gpu[] = [];
    const vao = (pos: Float32Array, nrm: Float32Array | null, idx: Uint32Array | null) => {
      const a = gl.createVertexArray()!;
      gl.bindVertexArray(a);
      const pb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      if (nrm) { const nb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, nb); gl.bufferData(gl.ARRAY_BUFFER, nrm, gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0); }
      else { gl.disableVertexAttribArray(1); gl.vertexAttrib3f(1, 0, 0, 1); }
      if (idx) { const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); }
      gl.bindVertexArray(null);
      return a;
    };
    for (const m of scene.meshes) out.push({ vao: vao(m.positions, m.normals, m.indices), count: m.indices.length, kind: "mesh", smooth: !!m.normals, color: [0, 0, 0, 1] });
    for (const l of scene.lines) out.push({ vao: vao(l.positions, null, null), count: l.positions.length / 3, kind: "lines", smooth: false, color: l.color });
    if (scene.damage.length) out.push({ vao: vao(scene.damage, null, null), count: scene.damage.length / 3, kind: "lines", smooth: false, color: [1, 0.66, 0.38, 1], damage: true });
    return out;
  }

  /** 渲染一帧到离屏画布（尺寸 = 设备像素），返回是否成功。damageAlpha 控制破口警示线的闪烁。 */
  render(scene: GLScene, p: GLPlacement, dpr: number, damageAlpha: number): boolean {
    const gl = this.gl;
    if (!gl || !this.prog) return false;
    const W = Math.max(1, Math.round(p.w * dpr)), H = Math.max(1, Math.round(p.h * dpr));
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    let gpu = this.built.get(scene);
    if (!gpu) { gpu = this.upload(gl, scene); this.built.set(scene, gpu); }
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0); gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);
    const { x: X, y: Y, z: Z } = p.basis, L = this.loc;
    gl.uniform3f(L.uRx, X[0], Y[0], Z[0]); gl.uniform3f(L.uRy, X[1], Y[1], Z[1]); gl.uniform3f(L.uRz, X[2], Y[2], Z[2]);
    gl.uniform3f(L.uPivot, p.pivot[0], p.pivot[1], p.pivot[2]);
    gl.uniform1f(L.uSize, p.size); gl.uniform1f(L.uDepth, p.depth); gl.uniform1f(L.uFocal, p.focal);
    gl.uniform1f(L.uCx, p.cx); gl.uniform1f(L.uCy, p.cy); gl.uniform1f(L.uW, p.w); gl.uniform1f(L.uH, p.h);
    gl.uniform1f(L.uNear, p.depth - 5); gl.uniform1f(L.uFar, p.depth + 5);
    // 光从右上方来（与画面里地球亮面的方向一致），略偏向镜头；镜头在相机坐标 (0,0,−depth)
    const ll = Math.hypot(0.75, 0.55, -0.25);
    gl.uniform3f(L.uLight, 0.75 / ll, 0.55 / ll, -0.25 / ll);
    gl.uniform3f(L.uEye, 0, 0, -p.depth);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    for (const g of gpu) {
      if (g.kind !== "mesh") continue;
      gl.uniform1i(L.uMode, g.smooth ? 1 : 0);
      gl.bindVertexArray(g.vao); gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, 0);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.uniform1i(L.uMode, 2);
    for (const g of gpu) {
      if (g.kind !== "lines") continue;
      const c = g.color;
      gl.uniform4f(L.uColor, c[0], c[1], c[2], g.damage ? damageAlpha : c[3]);
      gl.bindVertexArray(g.vao); gl.drawArrays(gl.LINES, 0, g.count);
    }
    gl.bindVertexArray(null);
    return true;
  }

  /**
   * 释放 WebGL2 上下文。VAO/buffer 缓存在 WeakMap 里没法枚举逐个 delete，
   * 用 WEBGL_lose_context 扩展整体回收上下文（显存与同页上下文配额一起释放）。
   * 调用方（heroScenes.disposeSolidRenderer）随后把单例置空，下次 drawApollo
   * 会 ??= 重建新实例，重新 compile + upload，成本一次性。
   */
  dispose(): void {
    this.built = new WeakMap();
    this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
    this.gl = null;
    this.prog = null;
  }
}
