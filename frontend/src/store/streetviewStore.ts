import { create } from "zustand";

interface StreetviewState {
  openImageId: string | null;
  open: (imageId: string) => void;
  close: () => void;
}

export const useStreetviewStore = create<StreetviewState>((set) => ({
  openImageId: null,
  open: (imageId) => set({ openImageId: imageId }),
  close: () => set({ openImageId: null }),
}));
