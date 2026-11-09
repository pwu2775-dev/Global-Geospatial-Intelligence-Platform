/** Weather API client. */

import apiClient from "./client";
import type {
  CurrentWeather,
  ForecastResponse,
  WeatherLayerInfo,
} from "../types";

export async function fetchCurrentWeather(
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<CurrentWeather> {
  const response = await apiClient.get<CurrentWeather>("/weather/current", {
    params: { lat, lon },
    signal,
  });
  return response.data;
}

export async function fetchWeatherForecast(
  lat: number,
  lon: number,
  hours = 24,
  signal?: AbortSignal,
): Promise<ForecastResponse> {
  const response = await apiClient.get<ForecastResponse>("/weather/forecast", {
    params: { lat, lon, hours },
    signal,
  });
  return response.data;
}

export async function fetchWeatherLayers(): Promise<WeatherLayerInfo[]> {
  const response = await apiClient.get<WeatherLayerInfo[]>("/weather/layers");
  return response.data;
}

interface OmCurrent { current: Record<string, number | null>; units: Record<string, string>; }

export async function fetchAirQuality(lat: number, lon: number): Promise<OmCurrent> {
  const r = await apiClient.get<OmCurrent>("/weather/airquality", { params: { lat, lon } });
  return r.data;
}
export async function fetchMarine(lat: number, lon: number): Promise<OmCurrent> {
  const r = await apiClient.get<OmCurrent>("/weather/marine", { params: { lat, lon } });
  return r.data;
}
