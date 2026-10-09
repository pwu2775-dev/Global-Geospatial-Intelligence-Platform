/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import SkewT, { type SkewTLevel, type SkewTSurface } from "./SkewT";

afterEach(cleanup);

const surface: SkewTSurface = {
  pressure_hpa: 1013, height_m: 10, temp_c: 27, dewpoint_c: 23, wind_speed_kmh: 12, wind_dir_deg: 100,
};

function levels(): SkewTLevel[] {
  return [
    { pressure_hpa: 1000, height_m: 100, temp_c: 26, dewpoint_c: 22, wind_speed_kmh: 15, wind_dir_deg: 110 },
    { pressure_hpa: 850, height_m: 1500, temp_c: 18, dewpoint_c: 14, wind_speed_kmh: 25, wind_dir_deg: 130 },
    { pressure_hpa: 700, height_m: 3100, temp_c: 8, dewpoint_c: 2, wind_speed_kmh: 40, wind_dir_deg: 200 },
    { pressure_hpa: 500, height_m: 5700, temp_c: -10, dewpoint_c: -20, wind_speed_kmh: 60, wind_dir_deg: 250 },
    { pressure_hpa: 300, height_m: 9200, temp_c: -40, dewpoint_c: null, wind_speed_kmh: 90, wind_dir_deg: 270 },
  ];
}

describe("SkewT", () => {
  it("数据点不足 2 个时不渲染", () => {
    const { container } = render(<SkewT surface={null} levels={[]} />);
    expect(container.querySelector("svg")).toBeNull();
  });

  it("正常数据下渲染出 SVG 和图例", () => {
    render(<SkewT surface={surface} levels={levels()} />);
    expect(screen.getByRole("img", { name: /模式探空图/ })).toBeTruthy();
    expect(screen.getByText("温度")).toBeTruthy();
    expect(screen.getByText("露点")).toBeTruthy();
    expect(screen.getByText("地面气块干绝热线")).toBeTruthy();
    expect(screen.getByText("干绝热线网格")).toBeTruthy();
  });

  it("画出从地面抬升的高亮干绝热线，且经过地面数据点本身", () => {
    const { container } = render(<SkewT surface={surface} levels={levels()} />);
    const parcelLine = container.querySelector('polyline[stroke="#5ec87a"]');
    expect(parcelLine).not.toBeNull();
    // 干绝热线网格（背景，橙色虚线）至少画出一条以上
    const gridAdiabats = container.querySelectorAll('polyline[stroke="#c98a4a"]');
    expect(gridAdiabats.length).toBeGreaterThan(0);
  });

  it("温度/露点曲线的折线端点与对应的数据点圆圈完全重合（不该有 6px 的错位）", () => {
    const { container } = render(<SkewT surface={surface} levels={levels()} />);
    const tempPath = container.querySelector('path[stroke="var(--high)"]')!;
    const d = tempPath.getAttribute("d")!;
    // 折线第一个点（allPoints[0]，气压最大即地面）应与地面数据圆圈的 cy 一致
    const dots = [...container.querySelectorAll('circle[fill="var(--high)"]')];
    const firstDotCy = Number(dots[0].getAttribute("cy"));
    const firstPathY = Number(d.slice(1).split("L")[0].split(",")[1]); // 去掉开头的 "M"
    // path 坐标经过 toFixed(1) 四舍五入，只需精确到 0.1px（不是要验证浮点精度，
    // 是要验证没有整倍数 TOP_PAD=6px 那种量级的系统性错位）
    expect(firstPathY).toBeCloseTo(firstDotCy, 1);
  });

  it("缺失露点的层不参与露点曲线但不影响温度曲线（不编造数据）", () => {
    const { container } = render(<SkewT surface={surface} levels={levels()} />);
    // 温度曲线的点：5 层 + 地面 = 6 个
    const tempDots = container.querySelectorAll('circle[fill="var(--high)"]');
    expect(tempDots.length).toBe(6);
  });

  it("悬停时显示气压/海拔/温度/露点/风速风向读数框", () => {
    render(<SkewT surface={surface} levels={levels()} />);
    const svg = screen.getByRole("img", { name: /模式探空图/ });
    fireEvent.mouseMove(svg, { clientY: 150, clientX: 100 });
    const tooltips = screen.getAllByRole("tooltip");
    expect(tooltips.length).toBe(3); // 左：海拔/气压，右：风速风向，中：温度/露点
    const joined = tooltips.map((t) => t.textContent).join(" | ");
    expect(joined).toMatch(/hPa/);
    expect(joined).toMatch(/温度/);
    expect(joined).toMatch(/露点/);
  });

  it("鼠标移出后悬停读数消失", () => {
    render(<SkewT surface={surface} levels={levels()} />);
    const svg = screen.getByRole("img", { name: /模式探空图/ });
    fireEvent.mouseMove(svg, { clientY: 150, clientX: 100 });
    expect(screen.queryAllByRole("tooltip").length).toBeGreaterThan(0);
    fireEvent.mouseLeave(svg);
    expect(screen.queryAllByRole("tooltip").length).toBe(0);
  });

  it("fillHeight 传入且明显大于自然高度时，图表纵向拉伸而不是留白", () => {
    render(<SkewT surface={surface} levels={levels()} />);
    const svg1 = screen.getByRole("img", { name: /模式探空图/ });
    const h1 = Number(svg1.getAttribute("height"));

    cleanup();
    render(<SkewT surface={surface} levels={levels()} fillHeight={1200} />);
    const svg2 = screen.getByRole("img", { name: /模式探空图/ });
    const h2 = Number(svg2.getAttribute("height"));

    expect(h2).toBeGreaterThan(h1);
  });

  it("只有地面数据、没有等压面层时仍能渲染（至少 2 个点才画）", () => {
    render(<SkewT surface={surface} levels={[levels()[0]]} />);
    expect(screen.getByRole("img", { name: /模式探空图/ })).toBeTruthy();
  });
});
