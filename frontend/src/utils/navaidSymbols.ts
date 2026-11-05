/**
 * 航空导航台 / 航点标准符号（canvas 手绘，供 MapLibre map.addImage 使用）。
 *
 * 符号形状遵循 FAA 航图公开标准（Aeronautical Chart User's Guide）：
 *   - VOR / VOR-DME / VORTAC：六边形（VOR-DME 内嵌方框，VORTAC 齿轮边）
 *   - DME：方框
 *   - TACAN：齿轮形圆
 *   - NDB / NDB-DME：圆 + 实心点（NDB-DME 内嵌方框）
 *   - Waypoint（航路点）：三角形
 *
 * 形状参考 Little Navmap 开源 userpoint 图标（项目非商用，无许可风险），
 * 但为适配深色底图与 MapLibre 图标居中，这里用 canvas 自绘（坐标居中、
 * 尺寸/描边统一），而非直接引用原 SVG（原 SVG 坐标偏移、缺 viewBox）。
 */

// 各类型 → 颜色（沿用既有图层分色观感）
const COLORS: Record<string, string> = {
  vor: "#5ab0e0",      // VOR 系全向信标：蓝
  dme: "#7fb0e0",      // DME / TACAN：浅蓝
  ndb: "#e0b05a",      // NDB 信标：琥珀
  wpt: "#5ee09a",      // 航点：绿
};

const STROKE = "rgba(10,18,24,0.85)";

/** 一张居中、带描边的六边形。size = 逻辑边长直径。 */
function hexagon(ctx: CanvasRenderingContext2D, r: number, color: string) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = 1.2; ctx.strokeStyle = STROKE; ctx.stroke();
}

/** 内嵌小方框（VOR-DME / NDB-DME 的中心 DME 框）。 */
function innerBox(ctx: CanvasRenderingContext2D, s: number, color: string) {
  ctx.beginPath();
  ctx.rect(-s / 2, -s / 2, s, s);
  ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = 0.8; ctx.strokeStyle = STROKE; ctx.stroke();
}

/** 实心圆（NDB 的中心点）。 */
function dot(ctx: CanvasRenderingContext2D, r: number, color: string) {
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = 0.8; ctx.strokeStyle = STROKE; ctx.stroke();
}

/** 方框（DME）。 */
function box(ctx: CanvasRenderingContext2D, s: number, color: string) {
  ctx.beginPath();
  ctx.rect(-s / 2, -s / 2, s, s);
  ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = 1.2; ctx.strokeStyle = STROKE; ctx.stroke();
}

/** 齿轮形圆（TACAN）：圆 + 外圈锯齿。 */
function gear(ctx: CanvasRenderingContext2D, r: number, teeth: number, color: string) {
  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a0 = (Math.PI * 2 / teeth) * i;
    const rOuter = r, rInner = r * 0.82;
    // 每个齿：外点 → 内点（交替）
    const x0 = Math.cos(a0) * rOuter, y0 = Math.sin(a0) * rOuter;
    const x1 = Math.cos(a0 + Math.PI / teeth) * rInner, y1 = Math.sin(a0 + Math.PI / teeth) * rInner;
    if (i === 0) ctx.moveTo(x0, y0); else ctx.lineTo(x0, y0);
    ctx.lineTo(x1, y1);
  }
  ctx.closePath();
  ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = 1.0; ctx.strokeStyle = STROKE; ctx.stroke();
  // 中心小圆
  ctx.beginPath(); ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(10,18,24,0.9)"; ctx.fill();
}

/** 三角形（航点）。 */
function triangle(ctx: CanvasRenderingContext2D, r: number, color: string) {
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.87, r * 0.5);
  ctx.lineTo(-r * 0.87, r * 0.5);
  ctx.closePath();
  ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = 1.0; ctx.strokeStyle = STROKE; ctx.stroke();
}

/** 圆 + 圆点（NDB）。 */
function ndbShape(ctx: CanvasRenderingContext2D, r: number, color: string) {
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(10,18,24,0.25)"; ctx.fill();
  ctx.lineWidth = 1.4; ctx.strokeStyle = color; ctx.stroke();
  dot(ctx, r * 0.32, color);
}

export interface SymbolImage {
  data: ImageData;
  pixelRatio: number;
}

/** 生成某类航点的图标 ImageData（2x 高清，逻辑尺寸约 22px）。 */
export function makeNavaidSymbol(kind: string, color?: string): SymbolImage {
  const S = 22;                 // 逻辑尺寸
  const dpr = 2;
  const px = S * dpr;
  const cv = document.createElement("canvas");
  cv.width = px; cv.height = px;
  const ctx = cv.getContext("2d")!;
  ctx.scale(dpr, dpr);
  ctx.translate(S / 2, S / 2);
  const r = S * 0.42;           // 主图形半径

  const c = color ?? COLORS[kind] ?? "#8ab";
  switch (kind) {
    case "vor":
      hexagon(ctx, r, c);
      break;
    case "vor-dme":
      hexagon(ctx, r, c);
      innerBox(ctx, r * 0.52, "rgba(10,18,24,0.9)");
      break;
    case "vortac":
      gear(ctx, r, 18, c);
      break;
    case "dme":
      box(ctx, r * 1.6, c);
      break;
    case "tacan":
      gear(ctx, r, 16, c);
      break;
    case "ndb":
      ndbShape(ctx, r, c);
      break;
    case "ndb-dme":
      ndbShape(ctx, r, c);
      innerBox(ctx, r * 0.52, "rgba(10,18,24,0.9)");
      break;
    case "wpt":
      triangle(ctx, r, c);
      break;
    default:
      dot(ctx, r * 0.5, c);
  }
  return { data: ctx.getImageData(0, 0, px, px), pixelRatio: dpr };
}

/** OurAirports 导航台 type → 符号 kind。 */
export function navaidKind(type: string): string {
  switch (type) {
    case "VOR": return "vor";
    case "VOR-DME": return "vor-dme";
    case "VORTAC": return "vortac";
    case "DME": return "dme";
    case "TACAN": return "tacan";
    case "NDB": return "ndb";
    case "NDB-DME": return "ndb-dme";
    default: return "vor";
  }
}