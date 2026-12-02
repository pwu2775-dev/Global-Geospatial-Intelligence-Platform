/** 桌面版检查更新接口（后端 app/api/v1/app_update.py）。 */
import apiClient from "./client";

export type UpdateChannel = "store" | "installer" | "dev";
export interface UpdateInfo { current_version: string; channel: UpdateChannel; store_url: string; releases_url: string }
export interface UpdateCheck {
  status: "latest" | "available" | "unavailable";
  latest_version: string | null;
  notes: string | null;
  published_at: string | null;
  asset: { name: string; size: number; url: string } | null;
  can_auto_install: boolean;
}
export interface UpdateProgress { state: "idle" | "downloading" | "verifying" | "ready" | "error"; received: number; total: number | null; error: string | null }

export const appUpdateApi = {
  info: async (): Promise<UpdateInfo> => (await apiClient.get("/app/update/info")).data,
  check: async (force = false): Promise<UpdateCheck> => (await apiClient.get("/app/update/check", { params: force ? { force: 1 } : undefined })).data,
  progress: async (): Promise<UpdateProgress> => (await apiClient.get("/app/update/progress")).data,
  download: async (): Promise<void> => { await apiClient.post("/app/update/download"); },
  install: async (): Promise<void> => { await apiClient.post("/app/update/install"); },
  openStore: async (): Promise<void> => { await apiClient.post("/app/update/open-store"); },
};
