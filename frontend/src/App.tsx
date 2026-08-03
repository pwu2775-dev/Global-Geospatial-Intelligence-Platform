/** GGIP Main Application Component. */

import { useState } from "react";
import maplibregl from "maplibre-gl";
import LandingPage from "./components/Landing/LandingPage";
import ErrorBoundary from "./components/common/ErrorBoundary";
import { useUIStore } from "./store/uiStore";
import MapView, { MapContext } from "./components/MapView/MapView";
import GlobeFX from "./components/MapView/GlobeFX";
import LoadingIndicator from "./components/MapView/LoadingIndicator";
import WeatherLayer from "./components/MapView/WeatherLayer";
import WindCanvas from "./components/MapView/WindCanvas";
import OceanCurrentCanvas from "./components/MapView/OceanCurrentCanvas";
import WaveCanvas from "./components/MapView/WaveCanvas";
import TideLayer from "./components/MapView/TideLayer";
import WeatherHeatmap from "./components/MapView/WeatherHeatmap";
import CycloneLayer from "./components/MapView/CycloneLayer";
import AirportsLayer from "./components/MapView/AirportsLayer";
import PortsLayer from "./components/MapView/PortsLayer";
import ShipLayer from "./components/MapView/ShipLayer";
import TerrainLayer from "./components/MapView/TerrainLayer";
import GraticuleLayer from "./components/MapView/GraticuleLayer";
import TerminatorLayer from "./components/MapView/TerminatorLayer";
import RouteNetworkLayer from "./components/MapView/RouteNetworkLayer";
import PowerGridLayer from "./components/MapView/PowerGridLayer";
import ConflictLayer from "./components/MapView/ConflictLayer";
import WeatherAlertsLayer from "./components/MapView/WeatherAlertsLayer";
import ChokepointLayer from "./components/MapView/ChokepointLayer";
import RadioStationLayer from "./components/MapView/RadioStationLayer";
import HFReceiverLayer from "./components/MapView/HFReceiverLayer";
import HumanitarianLayers from "./components/MapView/HumanitarianLayers";
import MediaPlayer from "./components/Broadcast/MediaPlayer";
import InfraExtraLayers from "./components/MapView/InfraExtraLayers";
import BuildingsLayer from "./components/MapView/BuildingsLayer";
import OverpassLayer from "./components/MapView/OverpassLayer";
import BoundariesLayer from "./components/MapView/BoundariesLayer";
import OsintRasterLayers from "./components/MapView/OsintRasterLayers";
import OsintFeedLayers from "./components/MapView/OsintFeedLayers";
import FeatureLayers from "./components/MapView/FeatureLayers";
import AirspaceLayer from "./components/MapView/AirspaceLayer";
import MilitaryAircraftLayer from "./components/MapView/MilitaryAircraftLayer";
import SatelliteLayer from "./components/MapView/SatelliteLayer";
import Satellites3DLayer from "./components/MapView/Satellites3DLayer";
import Aircraft3DLayer from "./components/MapView/Aircraft3DLayer";
import MapInteractions from "./components/MapView/MapInteractions";
import MapDiagnostics from "./components/MapView/MapDiagnostics";
import SpatialQuery from "./components/MapView/SpatialQuery";
import MeasureToolbar from "./components/MapView/MeasureToolbar";
import ScaleBar from "./components/MapView/ScaleBar";
import LegendBar from "./components/MapView/LegendBar";
import Header from "./components/Layout/Header";
import Sidebar from "./components/Layout/Sidebar";
import DetailPanel from "./components/Layout/DetailPanel";
import StatusBar from "./components/Layout/StatusBar";
import { useAircraft } from "./hooks/useAircraft";
import { useApplyAppearance } from "./hooks/useAppearance";
import { useShips } from "./hooks/useShips";
import { useCyclones } from "./hooks/useCyclones";
import "maplibre-gl/dist/maplibre-gl.css";

function DataDrivers() {
  // Hooks that depend on the map instance must run inside the provider.
  useAircraft();
  useShips();
  useCyclones();
  return null;
}

export default function App() {
  const view = useUIStore((s) => s.view);
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);
  useApplyAppearance();   // 应用外观设置（主题/强调色/字体/缩放）

  if (view === "landing") return <ErrorBoundary label="首页"><LandingPage /></ErrorBoundary>;

  return (
    <MapContext.Provider value={mapInstance}>
      <div style={{ width: "100vw", height: "100vh", overflow: "hidden", background: "var(--bg-0)" }}>
        {/* Header bar — top */}
        <Header />

        {/* Full-screen map container (sits behind all overlays) */}
        <MapView onMapReady={setMapInstance} />

        {/* 三维地球：大气层 + 星空背景增强 */}
        <GlobeFX />

        {/* 数据源诊断：集中捕获 MapLibre 加载失败 → 图层面板标红 */}
        <MapDiagnostics />

        {/* Map-bound data drivers */}
        <DataDrivers />

        {/* 图层子树独立错误边界：单个图层组件抛异常时，
            地图、侧栏、状态栏保持可用，不再整页白屏 */}
        <ErrorBoundary variant="layers" label="数据图层">

        {/* Centralized click/measure/track interactions */}
        <MapInteractions />

        {/* Spatial query (rect / radius → count + density heatmap) */}
        <SpatialQuery />

        {/* 3D terrain + contours (inside the WebGL context) */}
        <TerrainLayer />

        {/* Coordinate reference grids (graticule / UTM-GZD / MGRS) */}
        <GraticuleLayer />

        {/* Day/night terminator */}
        <TerminatorLayer />

        {/* Route networks (airline / shipping) */}
        <RouteNetworkLayer />

        {/* 全球电网基础设施（输电网/变电站/电厂·OpenInfraMap） */}
        <PowerGridLayer />

        {/* OpenInfraMap 扩展：油气管道/通信/供水 */}
        <InfraExtraLayers />

        {/* OSM 建筑轮廓（三维拉伸，高缩放按视野加载） */}
        <BuildingsLayer />

        {/* Overpass(任意 OSM 查询)结果渲染 */}
        <OverpassLayer />

        {/* 行政区划边界（国界 / 省州界·Natural Earth） */}
        <BoundariesLayer />

        {/* 冲突态势（乌克兰实时战线 + 静态/半静态冲突区） */}
        <ConflictLayer />

        {/* 天气预警（美国 NWS 官方预警多边形） */}
        <WeatherAlertsLayer />

        {/* 海运战略要冲（静态位置 + 实时 AIS 船舶计数） */}
        <ChokepointLayer />

        {/* 广播电台图层（点击电台点收听 / 点击城市列出本地节目） */}
        <RadioStationLayer />
        <HFReceiverLayer />
        <HumanitarianLayers />

        {/* OSINT sources: raster tiles (satellite/fires/radar/rail/sea) + feeds (quakes) */}
        <OsintRasterLayers />
        <OsintFeedLayers />

        {/* Strategic / killer layers: cables, volcanoes, datacenters, nuclear, bases */}
        <FeatureLayers />

        {/* 全球航空空域区划（FIR/UIR 边界） */}
        <AirspaceLayer />

        {/* Military: live public ADS-B military aircraft */}
        <MilitaryAircraftLayer />

        {/* Satellites: live SGP4-propagated orbital objects */}
        <SatelliteLayer />
        {/* 三维地球：按真实轨道高度悬浮渲染航天器 */}
        <Satellites3DLayer />
        {/* 三维地球：按真实气压高度悬浮渲染航空器（贴地符号层同时让位） */}
        <Aircraft3DLayer />

        {/* Windy-style canvas overlays */}
        <WindCanvas />
        <OceanCurrentCanvas />
        <WaveCanvas />
        <TideLayer />
        <WeatherHeatmap />
        <CycloneLayer />

        {/* Marker / vector layers */}
        <WeatherLayer />
        <AirportsLayer />
        <PortsLayer />
        <ShipLayer />

        </ErrorBoundary>

        {/* Legend */}
        <LegendBar />

        {/* Measurement tools */}
        <MeasureToolbar />

        {/* Left sidebar — overlays the map */}
        <Sidebar />

        {/* Right detail panel (aircraft / ship / weather) */}
        <DetailPanel />

        {/* 地景加载进度（谷歌地球式） */}
        <LoadingIndicator />

        {/* 广播电视浮动播放器（音频/HLS 视频，全局持续播放） */}
        <MediaPlayer />

        {/* 专业比例尺 — 右下角 */}
        <ScaleBar />

        {/* Status strip — bottom */}
        <StatusBar />
      </div>
    </MapContext.Provider>
  );
}
