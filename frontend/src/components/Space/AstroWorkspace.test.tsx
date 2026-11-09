// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("../Layout/FloatingPanel", () => ({
  default: ({ title, onClose, children }: {
    title: string; onClose: () => void; children: (size: { w: number; h: number }) => React.ReactNode;
  }) => (
    <div>
      <span>{title}</span>
      <button onClick={onClose}>关闭</button>
      {children({ w: 1000, h: 700 })}
    </div>
  ),
  makePanelGeom: () => ({}),
}));
vi.mock("./AstroTopic", () => ({ default: () => <div>天文观测内容</div> }));

import AstroOpenButton from "./AstroOpenButton";
import AstroWorkspace from "./AstroWorkspace";
import AstroHost from "./AstroHost";
import { useAstroStore } from "../../store/astroStore";

afterEach(() => {
  cleanup(); vi.clearAllMocks();
  useAstroStore.setState({ open: false, tab: "today" });
});

it("航天面板入口按钮可打开工作台，并支持直接落到指定分区", () => {
  render(<AstroOpenButton tab="sites" />);
  fireEvent.click(screen.getByRole("button"));
  expect(useAstroStore.getState().open).toBe(true);
  expect(useAstroStore.getState().tab).toBe("sites");
});

it("浮窗显示标题与内容，关闭后卸载", () => {
  useAstroStore.setState({ open: true, tab: "today" });
  render(<AstroWorkspace />);
  expect(screen.getByText(/天文观测工作台/)).toBeTruthy();
  expect(screen.getByText("天文观测内容")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "关闭" }));
  expect(screen.queryByText("天文观测内容")).toBeNull();
  expect(useAstroStore.getState().open).toBe(false);
});

it("Host 未打开时不渲染，打开后懒加载工作台", async () => {
  const { container } = render(<AstroHost />);
  expect(container.textContent).toBe("");
  useAstroStore.setState({ open: true, tab: "series" });
  await waitFor(() => expect(screen.getByText("天文观测内容")).toBeTruthy());
});
