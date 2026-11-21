/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import WaypointCoordCopy from "./WaypointCoordCopy";
import { formatDD } from "../../utils/coordinateFormat";

afterEach(() => cleanup());

const LAT = 38.98741;
const LON = -77.12093;

describe("航点弹窗坐标块", () => {
  it("默认只显示十进制度，不展示复制列表", () => {
    render(<WaypointCoordCopy lat={LAT} lon={LON} />);
    expect(screen.getByText(formatDD(LAT, LON))).toBeTruthy();
    expect(screen.queryByText("度分秒")).toBeNull();
    expect(screen.queryByText("MGRS")).toBeNull();
    expect(screen.queryByLabelText(/复制(十进制度|度分秒|MGRS|UTM)坐标/)).toBeNull();
    expect(screen.getByRole("button").getAttribute("aria-expanded")).toBe("false");
  });

  it("点箭头展开后显示完整可复制格式，再点收起", () => {
    render(<WaypointCoordCopy lat={LAT} lon={LON} />);
    const toggle = screen.getByRole("button", { name: "展开并复制坐标" });
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("度分秒")).toBeTruthy();
    expect(screen.getByText("MGRS")).toBeTruthy();
    expect(screen.getByText("UTM")).toBeTruthy();
    // 四行各自有复制按钮
    expect(screen.getAllByLabelText(/复制(十进制度|度分秒|MGRS|UTM)坐标/).length).toBe(4);
    fireEvent.click(screen.getByRole("button", { name: "收起坐标格式" }));
    expect(screen.queryByText("度分秒")).toBeNull();
  });
});
