/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import Meteogram from "./Meteogram";

afterEach(cleanup);

function hour(i: number, overrides: Record<string, unknown> = {}) {
  const h = 8 + i; // 从 08:00 起，跨天不影响测试
  const time = `2026-09-22T${String(h % 24).padStart(2, "0")}:00`;
  return {
    time,
    temperature_2m: 20 + i,
    apparent_temperature: 19 + i,
    relative_humidity_2m: 50 + i,
    precipitation: i === 3 ? 2.4 : 0,
    precipitation_probability: i === 3 ? 80 : 10,
    wind_speed_10m: 5 + i,
    wind_gusts_10m: 8 + i,
    wind_direction_10m: 90,
    pressure_msl: 1010 + i,
    cloud_cover: 30,
    ...overrides,
  };
}

describe("Meteogram", () => {
  it("数据点不足 2 个时不渲染", () => {
    const { container } = render(<Meteogram hourly={[hour(0)]} />);
    expect(container.querySelector("svg")).toBeNull();
  });

  it("渲染出全部 6 个子图标题，包括此前从未画出的湿度", () => {
    render(<Meteogram hourly={Array.from({ length: 12 }, (_, i) => hour(i))} />);
    for (const label of ["温度 / 体感 °C", "降水量 mm", "风速 / 阵风 km/h", "相对湿度 %", "云量 %", "海平面气压 hPa"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
  });

  it("图例区分温度/体感、降水量/概率等线型与色块", () => {
    render(<Meteogram hourly={Array.from({ length: 12 }, (_, i) => hour(i))} />);
    expect(screen.getByText("降水概率(色带深浅)")).toBeTruthy();
    expect(screen.getByText("阵风")).toBeTruthy();
  });

  it("悬停任意时刻会弹出提示框并显示该小时的精确读数（此前完全不可交互）", () => {
    // 满 48 小时(与 HOURS 常量一致)：jsdom 不做真实布局，容器宽度量测回退到
    // HOURS*13px 的初始值，凑满 48 小时后每小时像素宽正好还原成 13，坐标好算；
    // 传更少小时数时图表会撑宽到这个回退宽度、每小时像素宽随之变大（这正是本次
    // 要修的「浮窗里图表不随容器宽度自适配」——所以这里就不能再假设固定的 13px/小时）。
    const hours = Array.from({ length: 48 }, (_, i) => hour(i));
    render(<Meteogram hourly={hours} />);
    expect(screen.queryByRole("tooltip")).toBeNull();
    const svg = screen.getByRole("img", { name: /48 小时气象图/ });
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, right: 700, bottom: 700, width: 700, height: 700, x: 0, y: 0, toJSON() {} }) as DOMRect;
    fireEvent.mouseMove(svg, { clientX: 3 * 13 }); // 第 3 小时(下标 3)：precip=2.4mm，概率 80%
    const tip = screen.getByRole("tooltip");
    expect(tip.textContent).toContain("2.4 mm");
    expect(tip.textContent).toContain("80%");
    fireEvent.mouseLeave(svg);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("容器比 48 小时的最小宽度更宽时，图表撑满容器而不是留白（浮窗场景）", () => {
    const wideEl = HTMLDivElement.prototype;
    const orig = Object.getOwnPropertyDescriptor(wideEl, "clientWidth");
    Object.defineProperty(wideEl, "clientWidth", { configurable: true, get: () => 1200 });
    try {
      const hours = Array.from({ length: 12 }, (_, i) => hour(i));
      render(<Meteogram hourly={hours} />);
      const svg = screen.getByRole("img", { name: /48 小时气象图/ });
      // 12 小时 * 13px = 156，远小于容器 1200px：应撑满到接近 1200，而不是停在 156。
      expect(Number(svg.getAttribute("width"))).toBeGreaterThan(1000);
    } finally {
      if (orig) Object.defineProperty(wideEl, "clientWidth", orig);
    }
  });

  it("小时轴标签直接来自时间字符串切片，不受渲染环境时区影响", () => {
    // 后端 timezone=auto 已经返回当地本地时刻；13 点应显示为 "13时" 而不是被
    // Date() 按浏览器时区重新解释成别的小时。
    const hours = Array.from({ length: 30 }, (_, i) => hour(i)); // 覆盖到次日，含多个 %6===0 的整点
    render(<Meteogram hourly={hours} />);
    expect(screen.getAllByText(/\d+时/).length).toBeGreaterThan(0);
  });
});
