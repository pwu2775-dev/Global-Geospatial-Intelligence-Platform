/**
 * lightningStore.poll 的并发回归：
 *  - 4s 轮询遇上慢响应时两个并发 poll 会以同一 lastT 各拉一份增量，concat
 *    合并出重复点位；
 *  - 晚到的旧响应把 lastT 回拨，下一轮再拉重叠区间；
 *  - 换窗（setWindow）清空缓冲后，旧窗口的在途响应不得混回新缓冲。
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/client", () => ({ default: { get: vi.fn() } }));
import apiClient from "../api/client";
import { useLightningStore } from "./lightningStore";

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>;

const NOW = Date.now();
const strike = (t: number): [number, number, number, number] => [t, 30.5, 120.5, 4];
/** 只统计 strikes 拉取（setWindow 里还会调 pollStats 的另一个接口）。 */
const strikesCalls = () => get.mock.calls.filter(([url]) => url === "/weather/lightning/strikes");

beforeEach(() => {
  get.mockReset();
  useLightningStore.setState({ windowMin: 60, strikes: [], version: 0, lastT: 0, truncated: false, error: null });
});

describe("poll 在途互斥与 lastT 单调", () => {
  it("重叠 poll：同一代次在途时跳过本轮，不产生重复点位", async () => {
    let resolveA!: (r: any) => void;
    get.mockImplementationOnce(() => new Promise((res) => { resolveA = res; }));

    const p1 = useLightningStore.getState().poll();
    await useLightningStore.getState().poll(); // 上一次未返回：应被跳过

    expect(strikesCalls()).toHaveLength(1); // 第二发没有真的发请求
    resolveA({ data: { strikes: [strike(NOW - 2000), strike(NOW - 1000)], status: null } });
    await p1;

    expect(useLightningStore.getState().strikes).toHaveLength(2); // 没有合并出重复
    expect(useLightningStore.getState().lastT).toBe(NOW - 1000);
  });

  it("lastT 只前进不回拨：响应混入旧时间戳也不回写", async () => {
    useLightningStore.setState({ lastT: NOW - 5000, strikes: [strike(NOW - 5000)] });
    get.mockResolvedValueOnce({ data: { strikes: [strike(NOW - 8000), strike(NOW - 2000)], status: null } });

    await useLightningStore.getState().poll();

    // 旧时间戳不会把 lastT 拉回去（防御后端乱序）
    expect(useLightningStore.getState().lastT).toBe(NOW - 2000);
  });

  it("换窗后旧窗口的在途响应作废：不合并、不覆盖清空后的 lastT；新代次立即重拉不受旧在途阻塞", async () => {
    let resolveA!: (r: any) => void;
    get.mockImplementationOnce(() => new Promise((res) => { resolveA = res; }));
    const p1 = useLightningStore.getState().poll();

    // setWindow：清空 + gen++ + 立即 poll（新代次）+ pollStats
    get.mockResolvedValueOnce({ data: { strikes: [], status: null } }); // 新代次的立即 poll
    get.mockResolvedValueOnce({ data: { stats: {} } }); // pollStats
    useLightningStore.getState().setWindow(120);
    expect(strikesCalls()).toHaveLength(2); // 旧在途没有挡住换窗后的立即重拉

    resolveA({ data: { strikes: [strike(NOW - 90_000)], status: null } }); // 旧窗口的响应此刻才到
    await p1;

    const s = useLightningStore.getState();
    expect(s.strikes).toHaveLength(0); // 旧窗口点位没有混进新缓冲
    expect(s.lastT).toBe(0);           // 也没有回写旧 lastT
  });
});
