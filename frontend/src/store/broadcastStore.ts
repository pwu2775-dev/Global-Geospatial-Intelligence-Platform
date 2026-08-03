/** 广播/电视播放状态（全局，供浮动播放器与各面板共享）。 */

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface NowPlaying {
  kind: "radio" | "tv";
  name: string;
  url: string;              // 直连流地址（.pls 等需先经后端 resolve）
  needsResolve?: boolean;   // 播放前需 /broadcast/stream/resolve
  favicon?: string | null;
  homepage?: string | null;
  meta?: string | null;     // 副标题（国家/码率/分类等）
}

// 播放框尺寸限制（像素）
export const PLAYER_MIN_W = 240;
export const PLAYER_MIN_H = 132;
export const PLAYER_MAX_W = 820;
export const PLAYER_MAX_H = 600;

interface BroadcastState {
  now: NowPlaying | null;
  volume: number;           // 0..1
  muted: boolean;

  // 收藏夹
  favorites: NowPlaying[];

  // 播放框几何 + 锁定
  playerX: number | null;   // 左上角坐标（null = 用默认锚点）
  playerY: number | null;
  playerW: number;
  playerH: number;
  pinned: boolean;

  play: (n: NowPlaying) => void;
  stop: () => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;

  toggleFavorite: (n: NowPlaying) => void;
  isFavorite: (url: string) => boolean;

  setPlayerPos: (x: number, y: number) => void;
  setPlayerSize: (w: number, h: number) => void;
  togglePin: () => void;
}

export const useBroadcastStore = create<BroadcastState>()(
  persist(
    (set, get) => ({
      now: null,
      volume: 0.8,
      muted: false,
      favorites: [],
      playerX: null,
      playerY: null,
      playerW: 320,
      playerH: 210,
      pinned: false,

      play: (now) => set({ now }),
      stop: () => set({ now: null }),
      setVolume: (volume) => set({ volume, muted: volume === 0 }),
      toggleMute: () => set((s) => ({ muted: !s.muted })),

      toggleFavorite: (n) => set((s) => {
        const exists = s.favorites.some((f) => f.url === n.url);
        return {
          favorites: exists
            ? s.favorites.filter((f) => f.url !== n.url)
            : [{ kind: n.kind, name: n.name, url: n.url, needsResolve: n.needsResolve,
                 favicon: n.favicon ?? null, homepage: n.homepage ?? null, meta: n.meta ?? null }, ...s.favorites],
        };
      }),
      isFavorite: (url) => get().favorites.some((f) => f.url === url),

      setPlayerPos: (playerX, playerY) => set({ playerX, playerY }),
      setPlayerSize: (playerW, playerH) => set({ playerW, playerH }),
      togglePin: () => set((s) => ({ pinned: !s.pinned })),
    }),
    {
      name: "ggip-broadcast",
      // 记住音量、收藏、播放框位置/尺寸/锁定；不记住会话内正在播放的节目
      partialize: (s) => ({
        volume: s.volume, muted: s.muted, favorites: s.favorites,
        playerX: s.playerX, playerY: s.playerY, playerW: s.playerW, playerH: s.playerH, pinned: s.pinned,
      }),
    },
  ),
);
