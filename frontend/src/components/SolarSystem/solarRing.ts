/** 手写环形几何：Cesium 1.146 已移除 RingGeometry，用内/外缘三角带重建。
 * UV 约定：u = 径向（0=内缘 → 1=外缘），v = 角向；与常见的「横向条带」环贴图对齐。
 * 顶点带常量法线（0,0,1）以匹配 MaterialAppearance.MaterialSupport.TEXTURED。 */
import {
  BoundingSphere, Cartesian3, ComponentDatatype, Geometry, GeometryAttribute,
  GeometryAttributes, PrimitiveType, VertexFormat,
} from "cesium";

/** 与 TEXTURED 档一致：position + normal + st。 */
export const RING_VERTEX_FORMAT = new VertexFormat({ position: true, normal: true, st: true });

export function createRingGeometry(innerRadius: number, outerRadius: number, segments = 128): Geometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const sts: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const angle = t * Math.PI * 2;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    positions.push(cos * innerRadius, sin * innerRadius, 0);
    positions.push(cos * outerRadius, sin * outerRadius, 0);
    normals.push(0, 0, 1, 0, 0, 1);
    sts.push(0, t, 1, t);
  }
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }
  // 类型声明里 GeometryAttributes 构造无参（运行时接受对象），改为逐个赋值。
  const attributes = new GeometryAttributes();
  attributes.position = new GeometryAttribute({ componentDatatype: ComponentDatatype.DOUBLE, componentsPerAttribute: 3, values: new Float64Array(positions) });
  attributes.normal = new GeometryAttribute({ componentDatatype: ComponentDatatype.FLOAT, componentsPerAttribute: 3, values: new Float32Array(normals) });
  attributes.st = new GeometryAttribute({ componentDatatype: ComponentDatatype.FLOAT, componentsPerAttribute: 2, values: new Float32Array(sts) });
  return new Geometry({
    attributes,
    indices: new Uint32Array(indices),
    primitiveType: PrimitiveType.TRIANGLES,
    boundingSphere: new BoundingSphere(Cartesian3.ZERO, outerRadius),
  });
}
