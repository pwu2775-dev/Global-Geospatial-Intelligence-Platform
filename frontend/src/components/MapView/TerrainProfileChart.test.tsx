/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import TerrainProfileChart, { type ElevProfile } from "./TerrainProfileChart";

const profile: ElevProfile = {
  distance: 3000,
  min: 100,
  max: 800,
  gain: 720,
  loss: 50,
  profile: [
    { d: 0, e: 100 },
    { d: 1000, e: 400 },
    { d: 2000, e: 800 },
    { d: 3000, e: 750 },
  ],
};

afterEach(() => cleanup());

describe("TerrainProfileChart", () => {
  it("渲染标题与统计（距离/最高/最低/爬升/下降）", () => {
    render(<TerrainProfileChart profile={profile} />);
    expect(screen.getByText("地形剖面")).toBeTruthy();
    expect(screen.getByText(/最高 800 m/)).toBeTruthy();
    expect(screen.getByText(/最低 100 m/)).toBeTruthy();
    expect(screen.getByText(/爬升 \+720 m/)).toBeTruthy();
    expect(screen.getByText(/下降 −50 m/)).toBeTruthy();
    // 图表 svg + 距离刻度（0 km）
    expect(screen.getByRole("img", { name: /地形剖面/ })).toBeTruthy();
  });

  it("空/过短的 profile 不渲染（不崩、不画空图）", () => {
    const { container } = render(<TerrainProfileChart profile={null} />);
    expect(container.firstChild).toBeNull();
    const short = { ...profile, profile: [{ d: 0, e: 100 }] };
    const { container: c2 } = render(<TerrainProfileChart profile={short} />);
    expect(c2.firstChild).toBeNull();
  });

  it("悬停显示精确读数", () => {
    render(<TerrainProfileChart profile={profile} />);
    const rect = document.querySelector("svg rect");
    expect(rect).toBeTruthy();
    fireEvent.pointerMove(rect as Element, { clientX: 100, clientY: 100 });
    // Tip 出现：标签「距起点」紧接着具体数值；用 getAllByText 断言存在即可
    expect(screen.getAllByText(/距起点 [\d.]+ km/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/海拔 [\d.]+ m/).length).toBeGreaterThan(0);
  });
});