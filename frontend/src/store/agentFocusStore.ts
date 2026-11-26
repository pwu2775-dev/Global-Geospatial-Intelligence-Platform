import { create } from "zustand";
import type { AgentFocus } from "../components/MapView/agentFocusUtils";

type AgentFocusState = {
  focus: AgentFocus | null;
  layerEnabled: boolean;
  autoFollow: boolean;
  channelAvailable: boolean | null;
  channelMessage?: string;
  channelCode?: "clear_failed";
  locateRequest: { focus: AgentFocus; nonce: number } | null;
  setFocus: (focus: AgentFocus | null) => void;
  setLayerEnabled: (layerEnabled: boolean) => void;
  setAutoFollow: (autoFollow: boolean) => void;
  setChannelStatus: (available: boolean, message?: string, code?: "clear_failed") => void;
  requestLocate: () => void;
  clearFocus: () => void;
};

/** Agent 研判推送是会话态：不持久化，刷新后由 GET /mcp/focus 恢复最新值。 */
export const useAgentFocusStore = create<AgentFocusState>((set) => ({
  focus: null,
  layerEnabled: true,
  autoFollow: true,
  channelAvailable: null,
  channelMessage: undefined,
  locateRequest: null,
  setFocus: (focus) => set({ focus: focus ? { ...focus, receivedAt: focus.receivedAt ?? Date.now() } : null }),
  setLayerEnabled: (layerEnabled) => set({ layerEnabled }),
  setAutoFollow: (autoFollow) => set({ autoFollow }),
  setChannelStatus: (channelAvailable, channelMessage, channelCode) => set({
    channelAvailable,
    channelMessage: channelAvailable ? undefined : channelMessage,
    channelCode: channelAvailable ? undefined : channelCode,
  }),
  requestLocate: () => set((state) => state.focus ? {
    locateRequest: { focus: state.focus, nonce: (state.locateRequest?.nonce ?? 0) + 1 },
  } : {}),
  clearFocus: () => set({ focus: null }),
}));
