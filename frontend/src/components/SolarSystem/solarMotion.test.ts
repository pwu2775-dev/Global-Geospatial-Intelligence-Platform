import { Cartesian3 } from "cesium";
import { expect, it } from "vitest";
import { SolarMotion } from "./solarMotion";

it("采样间连续显示，新采样从当前画面位置衔接，跳时可直接复位",()=>{
  const motion=new SolarMotion();
  motion.update(399,new Cartesian3(0,0,0),0);
  motion.update(399,new Cartesian3(100,0,0),10);
  expect(motion.position(399,235)?.x).toBeCloseTo(50);
  motion.update(399,new Cartesian3(200,0,0),235);
  expect(motion.position(399,235)?.x).toBeCloseTo(50);
  expect(motion.position(399,685)?.x).toBeCloseTo(200);
  motion.clear();
  motion.update(399,new Cartesian3(1000,0,0),700);
  expect(motion.position(399,700)?.x).toBe(1000);
});
