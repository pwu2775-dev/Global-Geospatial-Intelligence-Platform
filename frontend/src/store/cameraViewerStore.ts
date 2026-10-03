/**
 * 监控快照查看器的开关状态。
 *
 * 放 store 而不是组件内部 state：地图弹窗与侧栏「监控」面板两个入口都要能打开
 * **同一个**查看器；而查看器本身挂载在 MapWorkspace——若挂在面板里，用户从地图
 * 弹窗打开后一切侧栏标签就会把它连带卸载掉。
 */
import { create } from "zustand";

export interface CameraTarget {
  /** 稳定相机键（见 utils/cameraFilter 的 cameraIdFor） */
  cam: string;
  kind: "snapshot" | "live";
  name: string;
  source: string;
  city?: string;
  lat: number;
  lon: number;
  feed_url?: string | null;
  video_id?: string;
}

interface CameraViewerState {
  target: CameraTarget | null;
  open: (target: CameraTarget) => void;
  close: () => void;
}

export const useCameraViewerStore = create<CameraViewerState>((set) => ({
  target: null,
  open: (target) => set({ target }),
  close: () => set({ target: null }),
}));
