import { beforeEach, describe, expect, it, vi } from "vitest";

const playCue = vi.hoisted(() => vi.fn(() => true));
vi.mock("../utils/sound", () => ({ playCue }));

import { NOTICE_MAX, useNoticeStore } from "./noticeStore";

beforeEach(() => { useNoticeStore.getState().clear(); playCue.mockClear(); });

describe("noticeStore", () => {
  it("新通知响一次对应音型，同 id 再推只更新不重复响", () => {
    const { push } = useNoticeStore.getState();
    push({ id: "x", tone: "error", title: "Overpass 查询失败" });
    push({ id: "x", tone: "error", title: "Overpass 查询失败（重试中）" });
    expect(useNoticeStore.getState().notices).toHaveLength(1);
    expect(useNoticeStore.getState().notices[0].title).toContain("重试中");
    expect(playCue).toHaveBeenCalledTimes(1);
    expect(playCue).toHaveBeenCalledWith("error");
  });
  it("警报按类型选音型；silent 不响", () => {
    const { push } = useNoticeStore.getState();
    push({ id: "a", tone: "alert", kind: "conflict", title: "t" });
    push({ id: "b", tone: "alert", kind: "weather", title: "t", silent: true });
    expect(playCue).toHaveBeenCalledTimes(1);
    expect(playCue).toHaveBeenCalledWith("conflict");
  });
  it("dismiss 先进入离场状态，remove 才真正移除；超过上限时最旧的离场", () => {
    const { push, dismiss, remove } = useNoticeStore.getState();
    for (let i = 0; i <= NOTICE_MAX; i++) push({ id: `n${i}`, tone: "info", title: `${i}`, silent: true });
    const list = useNoticeStore.getState().notices;
    expect(list.find((n) => n.id === "n0")?.leaving).toBe(true);
    expect(list.filter((n) => !n.leaving)).toHaveLength(NOTICE_MAX);
    dismiss("n1");
    expect(useNoticeStore.getState().notices.find((n) => n.id === "n1")?.leaving).toBe(true);
    remove("n1");
    expect(useNoticeStore.getState().notices.some((n) => n.id === "n1")).toBe(false);
  });
});
