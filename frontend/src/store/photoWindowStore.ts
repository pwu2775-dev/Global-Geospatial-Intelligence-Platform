import { create } from "zustand";
import type { PhotoGalleryData } from "../api/photos";
export interface PhotoWindowLocation { lat: number; lon: number; radius: number; group: string; selectedTitle?: string; initialData?: PhotoGalleryData }
export const usePhotoWindowStore = create<{ location: PhotoWindowLocation | null; open(location: PhotoWindowLocation): void; close(): void }>(set => ({
  location: null, open: location => set({ location }), close: () => set({ location: null }),
}));
