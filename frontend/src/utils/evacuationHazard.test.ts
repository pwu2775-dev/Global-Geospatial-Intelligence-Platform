import { describe, expect, it } from "vitest";
import { formatSeverity, evacuationErrorMessage, filterHazardFeatures, formatRouteCrossing, formatTimeWindow, groupCandidatesBySafety, type HazardCandidate } from "./evacuationHazard";

const feature = (effect: string): GeoJSON.Feature => ({
  type: "Feature",
  geometry: { type: "Polygon", coordinates: [] },
  properties: { effect },
});

const candidate = (name: string, safety: HazardCandidate["safety"], duration_s: number): HazardCandidate => ({
  name, safety, duration_s,
});

describe("filterHazardFeatures", () => {
  it("只保留当前灾种可用于危险场的 effect", () => {
    const features = [feature("overpressure"), feature("casualty-zone"), feature("fallout")];

    expect(filterHazardFeatures("nuclear", features).map((item) => item.properties?.effect))
      .toEqual(["overpressure", "fallout"]);
  });

  it("不会把其它灾种或统计要素回传", () => {
    const features = [feature("flood"), feature("intensity"), feature("affected-place")];

    expect(filterHazardFeatures("earthquake", features).map((item) => item.properties?.effect))
      .toEqual(["intensity"]);
  });
});

describe("groupCandidatesBySafety", () => {
  it("按安全层级排序，并在同层按耗时排序", () => {
    const groups = groupCandidatesBySafety([
      candidate("不安全", "unsafe", 60),
      candidate("安全但慢", "safe", 300),
      candidate("边缘", "marginal", 40),
      candidate("安全且快", "safe", 120),
    ]);

    expect(groups.map((group) => group.safety)).toEqual(["safe", "marginal", "unsafe"]);
    expect(groups[0].candidates.map((item) => item.name)).toEqual(["安全且快", "安全但慢"]);
  });
});

describe("风险文案", () => {
  it("将空路线穿越明确为未穿越", () => {
    expect(formatRouteCrossing([])).toBe("未穿越危险区");
  });

  it("将缺少真实路由的 null 明确为未知", () => {
    expect(formatRouteCrossing(null)).toBe("未知（该候选没有真实路由几何）");
  });

  it("有时间窗时给出耗时、窗口和富余", () => {
    expect(formatTimeWindow(300, 600, true, 300)).toEqual({
      text: "耗时 5 分钟 / 窗口 10 分钟 / 富余 5 分钟",
      late: false,
    });
  });

  it("来不及时明确标红，null 时间判定显示无时间窗", () => {
    expect(formatTimeWindow(900, 600, false, -300)).toEqual({
      text: "耗时 15 分钟 / 窗口 10 分钟 / 富余 -5 分钟（来不及）",
      late: true,
    });
    expect(formatTimeWindow(300, null, null, null)).toEqual({ text: "无时间窗", late: false });
  });
});

describe("时间窗与穿越文案的诚实性（真实推演实测暴露）", () => {
  it("危险已作用于起点时，要说清楚是「已发生」而不是笼统的「无时间窗」", () => {
    // 真实核推演：冲击波 arrival_s 全为 0、起点就在爆心。若与「这个灾种没有时间
    // 维度」用同一句话表述，用户读不出「快慢都无济于事」这个关键区别。
    const r = formatTimeWindow(300, 0, null, null, true);
    expect(r.text).toContain("危险已作用于起点");
    expect(r.late).toBe(false);
  });

  it("没有时间窗与已发生要区分开", () => {
    expect(formatTimeWindow(300, null, null, null, false).text).toBe("无时间窗");
  });

  it("来不及时标红并给出负富余", () => {
    const r = formatTimeWindow(600, 300, false, -300);
    expect(r.late).toBe(true);
    expect(r.text).toContain("来不及");
  });

  it("穿越条数被压缩时要如实说明总数", () => {
    // 同心环灾害下一条路线可能穿越十几个环；压缩是为了可读，不能让用户以为只有几个。
    const r = formatRouteCrossing([{ label: "20 psi" }, { label: "5 psi" }], 11);
    expect(r).toContain("共穿越 11 个危险区");
  });

  it("展示条数等于总数时不画蛇添足", () => {
    expect(formatRouteCrossing([{ label: "20 psi" }], 1)).not.toContain("共穿越");
  });

  it("未知与未穿越必须可区分", () => {
    expect(formatRouteCrossing(null)).toContain("未知");
    expect(formatRouteCrossing([])).toBe("未穿越危险区");
  });
});

describe("evacuationErrorMessage", () => {
  it("客户端超时不能报成「服务不可达」", () => {
    // 疏散推演本来就可能跑一两分钟；把超时说成服务挂了，会让用户放弃重试
    // 或去排查一个根本不存在的故障。浏览器实测中被这样误导过一次。
    const msg = evacuationErrorMessage({ code: "ECONNABORTED", message: "timeout of 60000ms exceeded" });
    expect(msg).toContain("超时");
    expect(msg).not.toContain("不可达，请稍后重试。");
  });

  it("400 明确指向参数问题", () => {
    expect(evacuationErrorMessage({ response: { status: 400 } })).toContain("参数不合法");
  });

  it("其它失败仍按服务不可达处理", () => {
    expect(evacuationErrorMessage(new Error("Network Error"))).toContain("暂不可达");
  });
});

describe("formatSeverity", () => {
  it("危险等级不能把英文枚举值直接显示给用户", () => {
    expect(formatSeverity("severe")).toBe("严重");
    expect(formatSeverity("lethal")).toBe("致命");
  });
  it("不在危险区时给出明确说法", () => {
    expect(formatSeverity(null)).toBe("不在危险区");
  });
});
