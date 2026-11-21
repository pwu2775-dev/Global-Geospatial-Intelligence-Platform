import { describe, expect, it } from "vitest";
import { arrivalRows, connectivity, linkedIps, sepSourceFlare, verifyWindow } from "./helioAnalysis";
import { drawableEvents } from "./useHelio";
import type { HelioEvent } from "../../store/spaceWeatherStore";

// 2024-05-08 的真实 DONKI 记录（截取字段）
const CME: HelioEvent = {
  id: "2024-05-08T05:36:00-CME-001", kind: "CME", time: "2024-05-08T05:36:00Z",
  geometry: { lat: -7, lon: 9, half_angle: 43, speed: 870, time21_5: "2024-05-08T09:30:00Z" },
  enlil: { kp_max: 8, impacts: [
    { location: "Earth", arrival: "2024-05-10T12:14:00Z", glancing: false, minor: false },
    { location: "STEREO A", arrival: "2024-05-10T07:28:00Z", glancing: false, minor: false },
  ] },
  linked: ["2024-05-08T04:37:00-FLR-001", "2024-05-10T16:36:00-IPS-001"],
};
const FLR: HelioEvent = { id: "2024-05-08T04:37:00-FLR-001", kind: "FLR", time: "2024-05-08T04:37:00Z", peak: "2024-05-08T05:09:00Z", class: "X1.0", source_location: "S22W12", linked: [CME.id] };
const IPS: HelioEvent = { id: "2024-05-10T16:36:00-IPS-001", kind: "IPS", time: "2024-05-10T16:36:00Z", location: "Earth", linked: [] };
const SEP: HelioEvent = { id: "2024-05-08T06:00:00-SEP-001", kind: "SEP", time: "2024-05-08T06:00:00Z", linked: [] };
const ALL = [FLR, CME, SEP, IPS];
const CHAINS = [[FLR.id, CME.id, SEP.id, IPS.id]];

describe("helioAnalysis", () => {
  it("找出与 CME 关联的实测激波", () => {
    expect(linkedIps(CME, ALL).get("Earth")).toBe(Date.parse(IPS.time));
  });

  it("到达预报表：地球一行有 DBM、ENLIL、实测与误差；误差 = 实测 − 预报", () => {
    const rows = arrivalRows(CME, ALL, 420, () => undefined);
    const earth = rows[0];
    expect(earth.location).toBe("Earth");
    expect(earth.sepDeg).toBeLessThan(20);
    expect(earth.enlil).toBe(Date.parse("2024-05-10T12:14:00Z"));
    expect(earth.errEnlil).toBeCloseTo(4.37, 1);
    // DBM 应在 1.5–3 天内到达（870 km/s）
    expect((earth.dbm! - Date.parse(CME.geometry!.time21_5)) / 86_400_000).toBeGreaterThan(1.5);
    expect((earth.dbm! - Date.parse(CME.geometry!.time21_5)) / 86_400_000).toBeLessThan(3);
    const stereo = rows.find((r) => r.location === "STEREO A")!;
    expect(stereo.dbm).toBeNull();                    // 工作区里没有 STEREO-A 的位置
    expect(stereo.enlil).toBe(Date.parse("2024-05-10T07:28:00Z"));
  });

  it("窗口验证只统计有实测的样本", () => {
    const v = verifyWindow(ALL, () => 420, () => undefined);
    expect(v.cases).toHaveLength(1);
    expect(v.enlil.n).toBe(1);
    expect(v.enlil.bias).toBeCloseTo(4.37, 1);
  });

  it("SEP 沿事件链找到源耀斑，地球的磁连通经度差合理", () => {
    const src = sepSourceFlare(SEP, ALL, CHAINS)!;
    expect(src.id).toBe(FLR.id);
    const rows = connectivity(src, Date.parse(SEP.time), 400, [{ id: 399, name: "地球", position: undefined }]);
    // 地球足点约 W61，源 W12 → 经度差约 +49°
    expect(rows[0].sepLon).toBeGreaterThan(40);
    expect(rows[0].sepLon).toBeLessThan(58);
  });

  it("场景默认只画重点 CME，可切换全部", () => {
    const slow: HelioEvent = { ...CME, id: "slow", enlil: null, geometry: { ...CME.geometry!, speed: 400 } };
    const noGeo: HelioEvent = { ...CME, id: "nogeo", geometry: null };
    const c1: HelioEvent = { ...FLR, id: "c1", class: "C1.0", linked: [] };
    expect(drawableEvents([CME, slow, noGeo, FLR, c1]).map((e) => e.id)).toEqual([CME.id, FLR.id]);
    expect(drawableEvents([CME, slow], true).map((e) => e.id)).toEqual([CME.id, "slow"]);
    expect(drawableEvents([slow], false, "slow").map((e) => e.id)).toEqual(["slow"]);
  });
});
