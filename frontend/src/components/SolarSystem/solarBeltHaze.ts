/**
 * 小天体带的「密度光晕」：黄道面上的一张方形面片，贴图由真实天体位置撒点 + 模糊得到（splatDensity），
 * 所以特洛伊群的两团、希尔达群的三角、柯克伍德空隙（被偏心率抹开后）都来自数据，不是手画的环。
 * 位置每次重算后（小行星每 1 天、TNO 每 10 天）重写一次贴图。
 */

import {
  BoundingSphere, Cartesian3, Color, ComponentDatatype, Geometry, GeometryAttribute, GeometryInstance, Material, MaterialAppearance,
  Primitive, PrimitiveType, type Viewer,
} from "cesium";

const OBL = 23.4392911 * Math.PI / 180;
const EX = [1, 0, 0], EY = [0, Math.cos(OBL), Math.sin(OBL)];

export interface HazeControl { update: (density: Float32Array) => void; setShow: (v: boolean) => void; destroy: () => void }

export function installHaze(viewer: Viewer, opt: { radius: number; n: number; rgb: [number, number, number]; maxAlpha: number; gamma?: number }): HazeControl {
  const R = opt.radius, N = opt.n, gamma = opt.gamma ?? 0.6;
  const corner = (sx: number, sy: number) => [sx * R * EX[0] + sy * R * EY[0], sx * R * EX[1] + sy * R * EY[1], sx * R * EX[2] + sy * R * EY[2]];
  const pos = new Float64Array([...corner(-1, -1), ...corner(1, -1), ...corner(1, 1), ...corner(-1, 1)]);
  const geometry = new Geometry({
    attributes: {
      position: new GeometryAttribute({ componentDatatype: ComponentDatatype.DOUBLE, componentsPerAttribute: 3, values: pos }),
      st: new GeometryAttribute({ componentDatatype: ComponentDatatype.FLOAT, componentsPerAttribute: 2, values: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]) }),
    } as never,
    indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
    primitiveType: PrimitiveType.TRIANGLES,
    boundingSphere: new BoundingSphere(Cartesian3.ZERO, R * Math.SQRT2),
  });
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = N;
  const ctx = canvas.getContext("2d")!;
  // 必须显式声明 translucent：Cesium 按 material.isTranslucent() 决定是否混合，Image 材质默认按不透明画，
  // 透明处（画布预乘后 RGB 为 0）会变成一块黑方片挡住星空。
  const material = new Material({ fabric: { type: "Image", uniforms: { image: canvas, color: Color.WHITE } }, translucent: true });
  const primitive = viewer.scene.primitives.add(new Primitive({
    geometryInstances: new GeometryInstance({ geometry }),
    appearance: new MaterialAppearance({ material, flat: true, faceForward: true, translucent: true, closed: false }),
    asynchronous: false,
  })) as Primitive;
  primitive.show = false;

  return {
    update(d) {
      const img = ctx.createImageData(N, N);
      const [r, g, b] = opt.rgb;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        // 画布第 0 行在上（st 的 t = 1），网格第 0 行是 y = −R：上下翻转
        const v = d[j * N + i], o = ((N - 1 - j) * N + i) * 4;
        img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; // 低于 3% 的稀薄处直接透明：否则 gamma 提亮会给整片面片铺一层底色，把整个视野染灰
        const w = v < 0.03 ? 0 : (v - 0.03) / 0.97;
        img.data[o + 3] = Math.round(255 * opt.maxAlpha * Math.pow(w, gamma));
      }
      ctx.putImageData(img, 0, 0);
      // 同一个画布对象重新赋值不会触发重新上传，换一份拷贝
      const copy = document.createElement("canvas");
      copy.width = copy.height = N;
      copy.getContext("2d")!.drawImage(canvas, 0, 0);
      material.uniforms.image = copy;
      viewer.scene.requestRender();
    },
    setShow(v) { primitive.show = v; },
    destroy() { if (!viewer.isDestroyed()) viewer.scene.primitives.remove(primitive); },
  };
}
