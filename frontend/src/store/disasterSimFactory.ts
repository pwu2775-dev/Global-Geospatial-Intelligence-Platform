/**
 * 自然灾害推演（地震/洪水/海啸/野火/风暴）共用的 store 骨架：作用点取点、
 * 加载态、错误态、结果态。核打击推演单独用 simulationStore.ts（历史包袱 +
 * 额外的图层显示开关/持久化设置），不复用这个工厂，避免强行统一出一堆
 * 核推演才需要的字段。
 */

import { create } from "zustand";

export interface DisasterSimState<P, R> {
  groundZero: { lat: number; lon: number } | null;
  setGroundZero: (v: { lat: number; lon: number } | null) => void;
  /** 取点模式：开启后地图的下一次点击落为作用点，其它点击交互暂时让位。 */
  pickMode: boolean;
  setPickMode: (v: boolean) => void;

  params: P;
  setParams: (v: Partial<P>) => void;

  result: R | null;
  loading: boolean;
  error: string;
  setResult: (v: R | null) => void;
  setLoading: (v: boolean) => void;
  setError: (v: string) => void;

  /** 可选的"时间步"选择——部分推演（海啸到达时间环/野火多时间步蔓延）本来
   *  就按多个时间点一次性返回结果，进度条用这个字段筛选当前只显示到哪个
   *  时间点。null 表示不筛选（展示全部要素，向后兼容旧行为）；不需要时间
   *  进度条的推演类型不使用这个字段。 */
  stepValue: number | null;
  setStepValue: (v: number | null) => void;

  reset: () => void;
}

export function createDisasterStore<P extends object, R>(defaultParams: P) {
  return create<DisasterSimState<P, R>>((set) => ({
    groundZero: null,
    setGroundZero: (groundZero) => set({ groundZero, pickMode: false }),
    pickMode: false,
    setPickMode: (pickMode) => set({ pickMode }),

    params: defaultParams,
    // 改参数后旧结果立即作废：留着旧结果会让人以为图上画的是新参数的推演
    setParams: (p) => set((s) => ({ params: { ...s.params, ...p }, result: null })),

    result: null,
    loading: false,
    error: "",
    setResult: (result) => set({ result }),
    setLoading: (loading) => set({ loading }),
    setError: (error) => set({ error }),

    stepValue: null,
    setStepValue: (stepValue) => set({ stepValue }),

    reset: () => set({
      groundZero: null, pickMode: false, result: null, loading: false, error: "", stepValue: null,
    }),
  }));
}
