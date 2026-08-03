/** Click-to-inspect info popup for map features. */

import { useState } from "react";
import { useWeather } from "../../hooks/useWeather";

interface InfoPopupProps {
  lat: number;
  lon: number;
  onClose: () => void;
}

export default function InfoPopup({ lat, lon, onClose }: InfoPopupProps) {
  const { currentWeather, refresh } = useWeather(lat, lon);

  return (
    <div
      style={{
        position: "absolute",
        bottom: 40,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 25,
        background: "rgba(255,255,255,0.97)",
        borderRadius: 12,
        padding: 16,
        minWidth: 280,
        boxShadow: "0 4px 20px rgba(0,0,0,0.2)",
        fontSize: 13,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 8,
        }}
      >
        <strong>
          📍 {lat.toFixed(4)}, {lon.toFixed(4)}
        </strong>
        <button
          onClick={onClose}
          style={{
            border: "none",
            background: "none",
            cursor: "pointer",
            fontSize: 16,
            color: "#999",
          }}
        >
          ✕
        </button>
      </div>

      {currentWeather ? (
        <div>
          <div style={{ fontSize: 14, fontWeight: 500, marginBottom: 6 }}>
            {currentWeather.city_name || "Weather"}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
            {currentWeather.temperature_2m !== null && (
              <div>🌡️ {currentWeather.temperature_2m}°C</div>
            )}
            {currentWeather.wind_speed_10m !== null && (
              <div>💨 {currentWeather.wind_speed_10m} km/h</div>
            )}
            {currentWeather.precipitation !== null && (
              <div>🌧️ {currentWeather.precipitation} mm</div>
            )}
            {currentWeather.pressure_msl !== null && (
              <div>📊 {currentWeather.pressure_msl} hPa</div>
            )}
            {currentWeather.cloud_cover !== null && (
              <div>☁️ {currentWeather.cloud_cover}%</div>
            )}
          </div>
        </div>
      ) : (
        <div style={{ color: "#999" }}>
          Loading weather...
          <button
            onClick={() => refresh(lat, lon)}
            style={{
              marginLeft: 8,
              border: "1px solid #1a73e8",
              borderRadius: 4,
              background: "transparent",
              color: "#1a73e8",
              cursor: "pointer",
              fontSize: 12,
              padding: "2px 8px",
            }}
          >
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
