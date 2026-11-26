/** @vitest-environment jsdom */
/**
 * 地图交互中枢（测量读数据）的语言切换：模式标签、读数提示、手势提示与出行方式
 * 随语言换词，切到英 / 日后中文不残留。读数据在渲染期经 useCatalog 取词，
 * 因此换语言无需开关测量模式即可更新。
 */

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
vi.mock("../../api/client", () => ({ default: { get: vi.fn() } }));
import MapInteractions from "./MapInteractions";
import { useMapStore } from "../../store/mapStore";
import { useLanguageStore } from "../../i18n";

afterEach(() => {
  cleanup();
  useMapStore.getState().setMeasureMode("off");
  useLanguageStore.setState({ language: "zh-CN", manual: false });
});

it("测量读数据与档位按钮随语言换词，中文不残留", () => {
  useMapStore.getState().setMeasureMode("distance");
  render(<MapInteractions />);
  const body = () => document.body.textContent ?? "";
  expect(body()).toContain("测距");
  expect(body()).toContain("单击添加测距点");
  expect(body()).toContain("双击完成 · 右键撤销 · Esc 取消");

  act(() => useLanguageStore.getState().setLanguage("en"));
  expect(body()).toContain("Measure distance");
  expect(body()).toContain("Click to add a distance point");
  expect(body()).toContain("Double-click to finish");
  expect(body()).not.toContain("单击添加测距点");

  act(() => useLanguageStore.getState().setLanguage("ja"));
  expect(body()).toContain("距離測定");
  expect(body()).toContain("クリックして距離の測点を追加");
  expect(body()).not.toContain("Click to add a distance point");

  // 路线模式：模式标签、起终点提示与出行方式按钮
  act(() => useMapStore.getState().setMeasureMode("route"));
  expect(body()).toContain("経路計画");
  expect(body()).toContain("クリックして起点・終点を設定（複数可）");
  expect(body()).toContain("自動車");
  expect(body()).toContain("徒歩");
  expect(body()).toContain("自転車");

  // 人群估算：密度档位与说明随语言
  act(() => useMapStore.getState().setMeasureMode("crowd"));
  expect(body()).toContain("人数推定");
  expect(body()).toContain("領域を囲んで（3 点以上）人数を推定");
  expect(body()).toContain("疎");
  expect(body()).toContain("密");
});
