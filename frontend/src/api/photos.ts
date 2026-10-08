import apiClient from "./client";

export interface OnlinePhoto {
  title: string; label: string; author: string; license: string; license_url: string | null;
  date: string; description: string; source_url: string; coordinates: number[] | null; distance_km: number | null;
}
export interface PhotoGalleryData {
  photos: OnlinePhoto[]; places: { id: string; name: string; distance_km: number }[];
  warnings: string[]; radius_km: number; group: string; source: string;
}
export interface PhotoInfo {
  author: string; license: string; license_url: string | null; date: string; description: string;
  width?: number; height?: number;
}
export async function fetchPhotoGallery(lat: number, lon: number, radius: number, place: string, signal?: AbortSignal): Promise<PhotoGalleryData> {
  return (await apiClient.get<PhotoGalleryData>("/photos/gallery", { params: { lat, lon, radius, place }, signal })).data;
}
export async function fetchPhotoInfo(title: string, signal?: AbortSignal): Promise<PhotoInfo> {
  return (await apiClient.get<PhotoInfo>("/photos/info", { params: { title }, signal })).data;
}
export function photoUrl(title: string, variant: "thumbnail" | "display" = "thumbnail") {
  return `${apiClient.defaults.baseURL || "/api/v1"}/photos/image?title=${encodeURIComponent(title)}&variant=${variant}`;
}
export async function downloadPhoto(title: string, signal?: AbortSignal) {
  const result = await apiClient.get<Blob>("/photos/image", { params: { title, variant: "original", download: true }, responseType: "blob", signal, timeout: 45000 });
  const url = URL.createObjectURL(result.data), link = document.createElement("a");
  link.href = url; link.download = title.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
