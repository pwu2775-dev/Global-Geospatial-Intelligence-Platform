/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SolarStories, SolarTimeBar, SolarToolRail } from "./SolarHud";
import { SIM_MAX_MS, SIM_MIN_MS } from "./solarClock";

afterEach(() => cleanup());

const past = Date.parse("2015-07-14T11:49:00Z");

const timeProps = {
  minMs: SIM_MIN_MS, maxMs: SIM_MAX_MS, shareHint: "",
  onTogglePlay: vi.fn(), onRate: vi.fn(), onSeek: vi.fn(), onNow: vi.fn(),
  playing: false, rate: 1,
};

describe("底部连续时间条", () => {
  it("当前时刻 + 实时倍率才显示 LIVE", () => {
    render(<SolarTimeBar {...timeProps} epochMs={Date.now()} playing rate={1} />);
    expect(screen.getByText("LIVE")).toBeTruthy();
    expect(screen.getByText("实时 1×")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "实时" }).getAttribute("aria-checked")).toBe("true");
  });
  it("暂停在历史时刻时显示暂停与倍率，不伪装成 LIVE", () => {
    render(<SolarTimeBar {...timeProps} epochMs={past} />);
    expect(screen.getByText("暂停")).toBeTruthy();
    expect(screen.queryByText("LIVE")).toBeNull();
    expect(screen.getByText("实时 1×")).toBeTruthy();
  });
  it("速率按钮标出当前档，点击只改一次并在暂停时开始播放", () => {
    const onRate = vi.fn(), onTogglePlay = vi.fn();
    render(<SolarTimeBar {...timeProps} epochMs={past} playing={false} rate={1} onRate={onRate} onTogglePlay={onTogglePlay} />);
    expect(screen.getByRole("radio", { name: "实时" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "+1天" }));
    expect(onRate).toHaveBeenCalledTimes(1);
    expect(onRate).toHaveBeenCalledWith(86400);
    expect(onTogglePlay).toHaveBeenCalledTimes(1);
  });
  it("拖动时间轴时连续预览，松开才提交一次", () => {
    const onSeek = vi.fn(), onTogglePlay = vi.fn();
    render(<SolarTimeBar {...timeProps} epochMs={past} playing onSeek={onSeek} onTogglePlay={onTogglePlay} />);
    const slider = screen.getByRole("slider", { name: "模拟时刻" });
    fireEvent.pointerDown(slider);
    fireEvent.change(slider, { target: { value: String(past + 86_400_000) } });
    fireEvent.change(slider, { target: { value: String(past + 2 * 86_400_000) } });
    expect(onSeek).not.toHaveBeenCalled();
    expect(onTogglePlay).toHaveBeenCalledTimes(1);
    expect(screen.getByText("2015-07-16")).toBeTruthy();
    fireEvent.pointerUp(slider);
    expect(onSeek).toHaveBeenCalledTimes(1);
    expect(onSeek).toHaveBeenCalledWith(past + 2 * 86_400_000);
    expect(onTogglePlay).toHaveBeenCalledTimes(2);
  });
  it("播放、现在与逐日按钮触发回调", () => {
    const onTogglePlay = vi.fn(), onNow = vi.fn(), onSeek = vi.fn();
    render(<SolarTimeBar {...timeProps} epochMs={past} onTogglePlay={onTogglePlay} onNow={onNow} onSeek={onSeek} />);
    fireEvent.click(screen.getByRole("button", { name: "播放" }));
    fireEvent.click(screen.getByRole("button", { name: "现在" }));
    fireEvent.click(screen.getByRole("button", { name: "后一天" }));
    expect(onTogglePlay).toHaveBeenCalled();
    expect(onNow).toHaveBeenCalled();
    expect(onSeek).toHaveBeenCalledWith(past + 86_400_000);
  });
});

describe("右侧工具列与故事卡", () => {
  it("工具列按状态标记激活项并触发回调", () => {
    const onToggleBloom = vi.fn(), onToggleUnits = vi.fn(), onZoom = vi.fn(), onToggleFollow = vi.fn();
    render(<SolarToolRail onCatalog={vi.fn()} infoOpen={false} onInfo={vi.fn()}
      showOrbits onToggleOrbits={vi.fn()} bloom onToggleBloom={onToggleBloom}
      units="au" onToggleUnits={onToggleUnits} follow={false} onToggleFollow={onToggleFollow}
      layersOpen={false} onLayers={vi.fn()} measuring={false} onMeasure={vi.fn()} autoOrbit={false} onToggleAutoOrbit={vi.fn()}
      flood={false} onToggleFlood={vi.fn()} constellations={false} onToggleConstellations={vi.fn()}
      onHide={vi.fn()} onReset={vi.fn()} onZoom={onZoom} />);
    expect(screen.getByRole("button", { name: "显示行星轨迹" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "泛光" }));
    fireEvent.click(screen.getByRole("button", { name: "切换距离单位" }));
    fireEvent.click(screen.getByRole("button", { name: "放大" }));
    fireEvent.click(screen.getByRole("button", { name: "跟随选中目标" }));
    expect(onToggleBloom).toHaveBeenCalled();
    expect(onToggleUnits).toHaveBeenCalled();
    expect(onZoom).toHaveBeenCalledWith(true);
    expect(onToggleFollow).toHaveBeenCalled();
  });
  it("故事卡点击回调完整故事对象（时间/速率/目标）", () => {
    const onStory = vi.fn();
    render(<SolarStories collapsed={false} onToggle={vi.fn()} onStory={onStory} />);
    fireEvent.click(screen.getByText("新视野号飞掠冥王星"));
    expect(onStory).toHaveBeenCalledWith(expect.objectContaining({
      title: "新视野号飞掠冥王星", date: "2015-07-14T11:49", target: -98, rate: 3600,
    }));
  });
});
