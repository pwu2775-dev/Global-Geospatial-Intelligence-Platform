// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import LocalReceiversPanel from "./LocalReceiversPanel";
import { localReceiversApi, type ReceiverStatus } from "../../api/localReceivers";
import { useMapStore } from "../../store/mapStore";
import { useLocalReceiversStore } from "../../store/localReceiversStore";
import { useDataStore } from "../../store/dataStore";

vi.mock("../../api/localReceivers", () => ({ localReceiversApi: { list: vi.fn(), save: vi.fn(), remove: vi.fn(), probe: vi.fn(), snapshot: vi.fn() } }));
vi.mock("../../hooks/usePolling", () => ({ usePolling: vi.fn() }));
const status: ReceiverStatus = { id: "r1", name: "LAN receiver", kind: "adsb", url: "http://192.168.1.50:8080/data/aircraft.json", enabled: false, poll_seconds: 2, latitude: null, longitude: null, state: "connected", plotted: 0, total_seen: 0, demo: false };
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(localReceiversApi.list).mockResolvedValue([]);
  vi.mocked(localReceiversApi.save).mockResolvedValue(status);
  vi.mocked(localReceiversApi.probe).mockResolvedValue(status);
  useMapStore.setState({ activeLayerIds: new Set(["terrain-hillshade", "aircraft"]) });
  useLocalReceiversStore.setState({ snapshot: null, error: null, refresh: vi.fn().mockResolvedValue(undefined) });
});
afterEach(cleanup);

describe("本地接收机配置边界", () => {
  it("新配置默认停用；地址默认为空；测试未保存的连接不持久化且零目标仍在线", async () => {
    render(<LocalReceiversPanel />);
    expect((screen.getByLabelText("启用采集") as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText("HTTP JSON 地址") as HTMLInputElement).value).toBe("");
    // 空地址不能提交：默认值为空是有意为之（不内置任何真实局域网地址）
    fireEvent.click(screen.getByRole("button", { name: "测试连接" }));
    expect(await screen.findByText(/地址必须是有效的 HTTP/)).toBeTruthy();
    expect(localReceiversApi.probe).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("HTTP JSON 地址"), { target: { value: "http://192.168.1.50:8080/data/aircraft.json" } });
    fireEvent.click(screen.getByRole("button", { name: "测试连接" }));
    expect(await screen.findByText(/连接成功，当前 0 个目标/)).toBeTruthy();
    expect(localReceiversApi.save).not.toHaveBeenCalled();
    expect(localReceiversApi.probe).toHaveBeenCalledWith(expect.objectContaining({ enabled: false, kind: "adsb" }));
  });
  it.each(["adsb", "ais"] as const)("保存 %s 的正确地址，不自动更改图层", async (kind) => {
    render(<LocalReceiversPanel kind={kind} />);
    fireEvent.change(screen.getByLabelText("HTTP JSON 地址"), { target: { value: `http://192.168.1.50:${kind === "adsb" ? 8080 : 8081}/data/${kind === "ais" ? "ships" : "aircraft"}.json` } });
    fireEvent.click(screen.getByRole("button", { name: "保存接收机" }));
    await waitFor(() => expect(localReceiversApi.save).toHaveBeenCalledWith(expect.objectContaining({ kind, enabled: false, url: `http://192.168.1.50:${kind === "adsb" ? 8080 : 8081}/data/${kind === "ais" ? "ships" : "aircraft"}.json`, poll_seconds: 2, latitude: null, longitude: null }), undefined));
    expect([...useMapStore.getState().activeLayerIds]).toEqual(["terrain-hillshade", "aircraft"]);
  });
  it("显式显示本地 AIS 仅添加对应图层", () => {
    render(<LocalReceiversPanel kind="ais" />);
    fireEvent.click(screen.getByRole("button", { name: "显示本地 AIS 图层" }));
    expect([...useMapStore.getState().activeLayerIds]).toEqual(["terrain-hillshade", "aircraft", "ships-local"]);
  });
  it("错误隐藏异常详情；DEMO 连接显示非真实数据", async () => {
    vi.mocked(localReceiversApi.probe).mockRejectedValueOnce(new Error("secret stack private-path"));
    render(<LocalReceiversPanel />);
    fireEvent.change(screen.getByLabelText("HTTP JSON 地址"), { target: { value: "http://192.168.1.50:8080/data/aircraft.json" } });
    fireEvent.click(screen.getByRole("button", { name: "测试连接" }));
    expect((await screen.findByRole("alert")).textContent).toContain("操作失败");
    expect(screen.queryByText(/secret stack/)).toBeNull();
    vi.mocked(localReceiversApi.probe).mockResolvedValueOnce({ ...status, demo: true });
    fireEvent.click(screen.getByRole("button", { name: "测试连接" }));
    expect(await screen.findByText(/DEMO · 非真实接收数据/)).toBeTruthy();
  });
  it("无效地址及不成对坐标阻止提交", async () => {
    render(<LocalReceiversPanel />);
    fireEvent.change(screen.getByLabelText("HTTP JSON 地址"), { target: { value: "bad-url" } });
    fireEvent.click(screen.getByRole("button", { name: "测试连接" }));
    expect(await screen.findByText(/地址必须是有效的 HTTP/)).toBeTruthy();
    expect(localReceiversApi.probe).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("HTTP JSON 地址"), { target: { value: status.url } });
    fireEvent.change(screen.getByLabelText("接收机纬度"), { target: { value: "22" } });
    fireEvent.click(screen.getByRole("button", { name: "保存接收机" }));
    expect(await screen.findByText(/纬度和经度需要成对填写/)).toBeTruthy();
    expect(localReceiversApi.save).not.toHaveBeenCalled();
  });
  it("操作等待期间拒绝重复请求", async () => {
    let resolve!: (value: ReceiverStatus) => void;
    vi.mocked(localReceiversApi.probe).mockReturnValue(new Promise(done => { resolve = done; }));
    render(<LocalReceiversPanel />);
    fireEvent.change(screen.getByLabelText("HTTP JSON 地址"), { target: { value: "http://192.168.1.50:8080/data/aircraft.json" } });
    fireEvent.click(screen.getByRole("button", { name: "测试连接" }));
    fireEvent.click(screen.getByRole("button", { name: "测试连接" }));
    fireEvent.click(screen.getByRole("button", { name: "保存接收机" }));
    expect(localReceiversApi.probe).toHaveBeenCalledTimes(1);
    expect(localReceiversApi.save).not.toHaveBeenCalled();
    resolve(status);
    expect(await screen.findByText(/连接成功，当前 0 个目标/)).toBeTruthy();
  });
  it("保存配置显式启用并刷新状态，保留其他图层", async () => {
    vi.mocked(localReceiversApi.list).mockResolvedValue([status]);
    render(<LocalReceiversPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "启用" }));
    await waitFor(() => expect(localReceiversApi.save).toHaveBeenCalledWith({ kind: "adsb", name: status.name, url: status.url, enabled: true, poll_seconds: 2, latitude: null, longitude: null }, "r1"));
    expect([...useMapStore.getState().activeLayerIds]).toEqual(["terrain-hillshade", "aircraft"]);
    await waitFor(() => expect(useLocalReceiversStore.getState().refresh).toHaveBeenCalled());
  });
  it("无位置数及过期状态可见；选择新鲜航空器保留来源与 DEMO 属性", async () => {
    const now = Date.now() / 1000;
    vi.mocked(localReceiversApi.list).mockResolvedValue([status, { ...status, id: "old", name: "stale receiver" }]);
    useLocalReceiversStore.setState({ snapshot: { demo: true, updated_at: new Date().toISOString(), ships: [], receivers: [{ ...status, enabled: true, plotted: 1, without_position: 3 }, { ...status, id: "old", state: "stale" }], aircraft: [
      { icao24: "abc123", callsign: "LOCAL1", origin_country: null, longitude: 114, latitude: 22, altitude: 100, velocity: 10, heading: 0, vertical_rate: 0, on_ground: false, squawk: null, time_position: now, last_contact: null, source: "local-adsb", receiver_id: "r1", receiver_name: "LAN receiver", rssi: -10, local_demo: true },
      { icao24: "old123", callsign: "OLD1", origin_country: null, longitude: 114, latitude: 22, altitude: 100, velocity: 10, heading: 0, vertical_rate: 0, on_ground: false, squawk: null, time_position: now, last_contact: null, source: "local-adsb", receiver_id: "old" },
    ] } });
    render(<LocalReceiversPanel />);
    expect(await screen.findByText("无位置 3（不绘制）")).toBeTruthy();
    expect(screen.getByText(/源数据已过期/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /OLD1/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /LOCAL1/ }));
    expect(useDataStore.getState().selected).toEqual(expect.objectContaining({ kind: "aircraft", props: expect.objectContaining({ icao24: "abc123", receiver_name: "LAN receiver", rssi: -10, _lat: 22, _lon: 114, local_demo: true }) }));
    expect(useMapStore.getState().flyTarget).toEqual(expect.objectContaining({ lat: 22, lon: 114 }));
  });
});
