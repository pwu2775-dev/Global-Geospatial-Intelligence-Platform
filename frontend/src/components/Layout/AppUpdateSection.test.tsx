// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const click = async (el: HTMLElement) => { fireEvent.click(el); };

const api = vi.hoisted(() => ({
  info: vi.fn(), check: vi.fn(), progress: vi.fn(), download: vi.fn(), install: vi.fn(), openStore: vi.fn(),
}));
vi.mock("../../api/appUpdate", () => ({ appUpdateApi: api }));

import AppUpdateSection from "./AppUpdateSection";
import { autoCheckDue, useUpdateStore } from "../../store/updateStore";

const base = { releases_url: "https://example.org/releases", store_url: "ms-windows-store://downloadsandupdates", current_version: "0.1.0" };
const available = { status: "available", latest_version: "0.2.0", notes: null, published_at: null, asset: { name: "x.exe", size: 10, url: "https://github.com/x" }, can_auto_install: true };

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  localStorage.clear();
  useUpdateStore.setState({ info: null, check: null, progress: null, checking: false, checkedAt: null });
});

describe("AppUpdateSection", () => {
  it("商店渠道：有新版显示「前往微软商店更新」并调用 open-store", async () => {
    api.info.mockResolvedValue({ ...base, channel: "store" });
    api.check.mockResolvedValue(available);
    render(<AppUpdateSection />);
    await click(await screen.findByRole("button", { name: /检查更新|Check now/ }));
    const open = await screen.findByRole("button", { name: /前往微软商店更新|Update in Microsoft Store/ });
    await click(open);
    expect(api.openStore).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /下载更新|Download update/ })).toBeNull();
  });

  it("安装包渠道：可自动安装时给出「下载更新」", async () => {
    api.info.mockResolvedValue({ ...base, channel: "installer" });
    api.check.mockResolvedValue(available);
    render(<AppUpdateSection />);
    await click(await screen.findByRole("button", { name: /检查更新|Check now/ }));
    await click(await screen.findByRole("button", { name: /下载更新|Download update/ }));
    expect(api.download).toHaveBeenCalled();
  });

  it("上游不可用（私有仓库 404 等）：友好提示，不抛错", async () => {
    api.info.mockResolvedValue({ ...base, channel: "installer" });
    api.check.mockResolvedValue({ status: "unavailable", latest_version: null, notes: null, published_at: null, asset: null, can_auto_install: false });
    render(<AppUpdateSection />);
    await click(await screen.findByRole("button", { name: /检查更新|Check now/ }));
    expect(await screen.findByText(/暂时无法检查更新|Can't check for updates/)).toBeTruthy();
  });

  it("开发渠道：只提示不支持自动更新", async () => {
    api.info.mockResolvedValue({ ...base, channel: "dev" });
    render(<AppUpdateSection />);
    await waitFor(() => expect(screen.getByText(/不支持自动更新|aren't supported/)).toBeTruthy());
  });
});

describe("自动检查节流", () => {
  it("24 小时内不重复，超过则到期", () => {
    expect(autoCheckDue()).toBe(true);
    localStorage.setItem("ggip-update-last-check", String(Date.now()));
    expect(autoCheckDue()).toBe(false);
    expect(autoCheckDue(Date.now() + 25 * 3600 * 1000)).toBe(true);
  });
});
