import { create } from "zustand";
import { localReceiversApi, type LocalSnapshot } from "../api/localReceivers";
interface LocalReceiversState { snapshot: LocalSnapshot | null; error: string | null; refresh: () => Promise<void> }
let pending: Promise<void> | null = null;
export const useLocalReceiversStore = create<LocalReceiversState>((set) => ({
  snapshot: null, error: null,
  refresh: () => {
    if (pending) return pending;
    pending = localReceiversApi.snapshot().then(snapshot => set({ snapshot, error: null }))
      .catch(() => set({ snapshot: null, error: "无法连接 GGIP 本地接收机接口，请检查后端服务" }))
      .finally(() => { pending = null; });
    return pending;
  },
}));
