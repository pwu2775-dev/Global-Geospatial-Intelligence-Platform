import type { ThermalGrid } from "./types";

export interface TransectSample {
  distKm: number;
  lng: number;
  lat: number;
  cell: number | null;
}

function toRad(deg: number) {
  return (deg * Math.PI) / 180;
}

function haversine(lngA: number, latA: number, lngB: number, latB: number): number {
  const dLat = toRad(latB - latA);
  const dLng = toRad(lngB - lngA);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(latA)) * Math.cos(toRad(latB)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

export function sampleTransect(
  grid: ThermalGrid,
  a: [number, number],
  b: [number, number],
  n = 60,
): TransectSample[] {
  const count = Math.max(2, Math.round(n));
  const samples: TransectSample[] = [];

  for (let k = 0; k < count; k++) {
    const t = count === 1 ? 0 : k / (count - 1);
    const lng = a[0] + t * (b[0] - a[0]);
    const lat = a[1] + t * (b[1] - a[1]);
    const cell = (lng >= grid.bbox[0] && lng <= grid.bbox[2] &&
                  lat >= grid.bbox[1] && lat <= grid.bbox[3])
      ? ((Math.min(grid.rows - 1, Math.floor(((grid.bbox[3] - lat) / (grid.bbox[3] - grid.bbox[1])) * grid.rows)) * grid.cols) +
         Math.min(grid.cols - 1, Math.floor(((lng - grid.bbox[0]) / (grid.bbox[2] - grid.bbox[0])) * grid.cols)))
      : null;

    let distKm = 0;
    if (k > 0) {
      const prev = samples[k - 1];
      distKm = samples[k - 1].distKm + haversine(prev.lng, prev.lat, lng, lat);
    }

    samples.push({ distKm, lng, lat, cell });
  }

  return samples;
}

export function sampleField(
  grid: ThermalGrid,
  field: ArrayLike<number>,
  samples: TransectSample[],
): (number | null)[] {
  const [w, s, e, n] = grid.bbox;
  const { cols, rows } = grid;
  const result: (number | null)[] = new Array(samples.length);

  for (let i = 0; i < samples.length; i++) {
    const lng = samples[i].lng;
    const lat = samples[i].lat;

    if (lng < w || lng > e || lat < s || lat > n) {
      result[i] = null;
      continue;
    }

    let gx = ((lng - w) / (e - w)) * cols - 0.5;
    let gy = ((n - lat) / (n - s)) * rows - 0.5;

    gx = Math.max(0, Math.min(cols - 1, gx));
    gy = Math.max(0, Math.min(rows - 1, gy));

    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const x1 = Math.min(x0 + 1, cols - 1);
    const y1 = Math.min(y0 + 1, rows - 1);
    const wx = gx - x0;
    const wy = gy - y0;

    const v00 = field[y0 * cols + x0];
    const v10 = field[y0 * cols + x1];
    const v01 = field[y1 * cols + x0];
    const v11 = field[y1 * cols + x1];

    const v = v00 * (1 - wx) * (1 - wy) +
              v10 * wx * (1 - wy) +
              v01 * (1 - wx) * wy +
              v11 * wx * wy;

    result[i] = v;
  }

  return result;
}
