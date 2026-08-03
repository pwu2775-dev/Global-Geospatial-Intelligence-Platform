/** Hook for weather data fetching. */

import { useCallback, useEffect } from "react";
import { fetchCurrentWeather } from "../api/weather";
import { useDataStore } from "../store/dataStore";

export function useWeather(lat?: number, lon?: number) {
  const { currentWeather, setCurrentWeather, setError } = useDataStore();

  const fetchWeather = useCallback(
    async (latitude: number, longitude: number) => {
      try {
        const data = await fetchCurrentWeather(latitude, longitude);
        setCurrentWeather(data);
        setError(null);
      } catch (err) {
        console.error("Failed to fetch weather:", err);
      }
    },
    [setCurrentWeather, setError]
  );

  // If coordinates are provided, fetch weather for that location
  useEffect(() => {
    if (lat !== undefined && lon !== undefined) {
      fetchWeather(lat, lon);
    }
  }, [lat, lon, fetchWeather]);

  return {
    currentWeather,
    refresh: (latitude: number, longitude: number) =>
      fetchWeather(latitude, longitude),
  };
}
