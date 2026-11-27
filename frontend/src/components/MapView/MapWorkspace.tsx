/** Heavy map workspace, loaded only after desktop users enter the map. */

import { useState } from "react";
import NoticeStack from "../Notifications/NoticeStack";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import ErrorBoundary from "../common/ErrorBoundary";
import MediaPlayer from "../Broadcast/MediaPlayer";
import Header from "../Layout/Header";
import CityWatchBar from "../Layout/CityWatchBar";
import { OnlinePhotoWindow } from "../Layout/OnlinePhotos";
import Sidebar from "../Layout/Sidebar";
import DetailPanel from "../Layout/DetailPanel";
import StatusBar from "../Layout/StatusBar";
import { useAircraft } from "../../hooks/useAircraft";
import { useShips } from "../../hooks/useShips";
import { useCyclones } from "../../hooks/useCyclones";
import { useAircraftReplay } from "../../hooks/useAircraftReplay";
import { useShipReplay } from "../../hooks/useShipReplay";
import ReplayTimeline from "./ReplayTimeline";
import LayerLoadBanner from "./LayerLoadBanner";
import SolarHost from "../Space/SolarHost";
import LaunchAnalyticsHost from "../Space/LaunchAnalyticsHost";
import AstroHost from "../Space/AstroHost";
import MapView, { MapContext } from "./MapView";
import { useCatalog } from "../../i18n/catalog";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";
import GlobeFX from "./GlobeFX";
import LoadingIndicator from "./LoadingIndicator";
import WindCanvas from "./WindCanvas";
import OceanCurrentCanvas from "./OceanCurrentCanvas";
import WaveCanvas from "./WaveCanvas";
import TideLayer from "./TideLayer";
import LightningLayer from "./LightningLayer";
import SpaceWeatherImpactLayer from "./SpaceWeatherImpactLayer";
import WeatherHeatmap from "./WeatherHeatmap";
import CycloneLayer from "./CycloneLayer";
import AirportsLayer from "./AirportsLayer";
import AirportWeatherLayer from "./AirportWeatherLayer";
import SigmetLayer from "./SigmetLayer";
import SearchResultMarker from "./SearchResultMarker";
import WaybackDateGrid from "./WaybackDateGrid";
import DensityGrid from "./DensityGrid";
import CoverageBuffers from "./CoverageBuffers";
import ConflictWarningLayer from "./ConflictWarningLayer";
import ViewshedLayer from "./ViewshedLayer";
import NuclearBlastLayer from "./NuclearBlastLayer";
import NuclearCloud3DLayer from "./NuclearCloud3DLayer";
import EarthquakeLayer from "./EarthquakeLayer";
import FloodLayer from "./FloodLayer";
import TsunamiLayer from "./TsunamiLayer";
import WildfireLayer from "./WildfireLayer";
import StormLayer from "./StormLayer";
import UtilityLayer from "./UtilityLayer";
import AsteroidLayer from "./AsteroidLayer";
import AsteroidCloud3DLayer from "./AsteroidCloud3DLayer";
import EvacuationLayer from "./EvacuationLayer";
import OoniCountryLayer from "./OoniCountryLayer";
import PortsLayer from "./PortsLayer";
import ShipLayer from "./ShipLayer";
import TerrainLayer from "./TerrainLayer";
import GraticuleLayer from "./GraticuleLayer";
import TimezoneLayer from "./TimezoneLayer";
import TerminatorLayer from "./TerminatorLayer";
import RouteNetworkLayer from "./RouteNetworkLayer";
import PowerGridLayer from "./PowerGridLayer";
import ConflictLayer from "./ConflictLayer";
import WeatherAlertsLayer from "./WeatherAlertsLayer";
import ChokepointLayer from "./ChokepointLayer";
import RadioStationLayer from "./RadioStationLayer";
import HFReceiverLayer from "./HFReceiverLayer";
import HumanitarianLayers from "./HumanitarianLayers";
import DisasterLayers from "./DisasterLayers";
import Sentinel2SceneLayer from "./Sentinel2SceneLayer";
import Cbers4aSceneLayer from "./Cbers4aSceneLayer";
import VantorEventLayer from "./VantorEventLayer";
import MapillaryLayer from "./MapillaryLayer";
import StreetviewPanel from "./StreetviewPanel";
import TransitNetworkLayer from "./TransitNetworkLayer";
import TransitVehiclesLayer from "./TransitVehiclesLayer";
import TrafficFlowLayer from "./TrafficFlowLayer";
import TrafficIncidentsLayer from "./TrafficIncidentsLayer";
import TrafficSignalsLayer from "./TrafficSignalsLayer";
import TransportLayers from "./TransportLayers";
import GeologyLayer from "./GeologyLayer";
import AstroLayer from "./AstroLayer";
import ReconLayers from "./ReconLayers";
import UserPinsLayer from "./UserPinsLayer";
import PlotLayer from "./PlotLayer";
import ImportLayer from "./ImportLayer";
import ImportPanel from "./ImportPanel";
import TaiwanAdizLayer from "./TaiwanAdizLayer";
import GeoSatLayer from "./GeoSatLayer";
import PolarCapLayer from "./PolarCapLayer";
import HypsometricLayer from "./HypsometricLayer";
import SubsolarLayer from "./SubsolarLayer";
import RainPathLayer from "./RainPathLayer";
import RainPathAnalysis from "./RainPathAnalysis";
import PlotPanel from "./PlotPanel";
import MapContextMenu from "./MapContextMenu";
import BioNearbyPopup from "./BioNearbyPopup";
import BioDensityLayer from "./BioDensityLayer";
import FirmsLayer from "./FirmsLayer";
import InfraExtraLayers from "./InfraExtraLayers";
import BuildingsLayer from "./BuildingsLayer";
import Road3DLayer from "./Road3DLayer";
import Tiles3DLayer from "./Tiles3DLayer";
import ModelRepoLayer from "./ModelRepoLayer";
import PowerLiveLayer from "./PowerLiveLayer";
import OverpassLayer from "./OverpassLayer";
import BoundariesLayer from "./BoundariesLayer";
import DisputedBoundariesLayer from "./DisputedBoundariesLayer";
import OsintRasterLayers from "./OsintRasterLayers";
import OsintFeedLayers from "./OsintFeedLayers";
import FeatureLayers from "./FeatureLayers";
import AirspaceLayer from "./AirspaceLayer";
import NavaidsLayer from "./NavaidsLayer";
import WaypointsLayer from "./WaypointsLayer";
import MilitaryAircraftLayer from "./MilitaryAircraftLayer";
import SatelliteLayer from "./SatelliteLayer";
import Satellites3DLayer from "./Satellites3DLayer";
import Aircraft3DLayer from "./Aircraft3DLayer";
import MapInteractions from "./MapInteractions";
import MapDiagnostics from "./MapDiagnostics";
import SpatialQuery from "./SpatialQuery";
import SatelliteMosaicTool from "./SatelliteMosaicTool";
import RegionExportTool from "./RegionExportTool";
import CameraViewer from "../Surveillance/CameraViewer";
import MeasureToolbar from "./MeasureToolbar";
import ScaleBar from "./ScaleBar";
import LegendBar from "./LegendBar";
import AgentFocusLayer from "./AgentFocusLayer";
import UrbanThermalLayer from "./UrbanThermalLayer";
import ThematicLayer from "./ThematicLayer";
import SiteAnalysisPanel from './SiteAnalysisPanel';
import SiteAnalysisLayer from './SiteAnalysisLayer';
import HistoricalTyphoonLayer from "./HistoricalTyphoonLayer";
import UrbanThermalDashboard from "../Analysis/urbanThermal/Dashboard";

function DataDrivers() {
  useAircraft();
  useShips();
  useCyclones();
  useAircraftReplay();
  useShipReplay();
  return null;
}

export default function MapWorkspace() {
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);
  const tx = useCatalog(P6A_MAP_LAYERS, "p6aMapLayers");

  // 监控画面查看器：**独立**的边界与挂载点。
  // ① 独立边界：一个浮层不该能连带卸载整片地图图层——此前它与图层共用一个边界，
  //    查看器一旦抛错，225 行图层子树会被整体替换成故障提示。
  // ② 挂在这里而非侧栏面板内：切侧栏标签不会把它卸载。
  return (
    <MapContext.Provider value={mapInstance}>
      <div style={{ width: "calc(100 * var(--zvw))", height: "calc(100 * var(--zvh))", overflow: "hidden", background: "var(--bg-0)" }}>
        <Header><CityWatchBar /></Header>
        <OnlinePhotoWindow />
        <SolarHost />
        <LaunchAnalyticsHost />
        <AstroHost />
        <MapView onMapReady={setMapInstance} />
        <GlobeFX />
        <MapDiagnostics />
        <DataDrivers />

        <ErrorBoundary variant="layers" label={tx("mapLayersLabel")}>
          <MapInteractions />
          <MapContextMenu />
          <BioNearbyPopup />
          <SpatialQuery />
          <SatelliteMosaicTool />
          <RegionExportTool />
          <TerrainLayer />
          <GraticuleLayer />
          <TimezoneLayer />
          <TerminatorLayer />
          <RouteNetworkLayer />
          <PowerGridLayer />
          <InfraExtraLayers />
          <BuildingsLayer />
          <Road3DLayer />
          <Tiles3DLayer />
          <ModelRepoLayer />
          <PowerLiveLayer />
          <OverpassLayer />
          <BoundariesLayer />
          <DisputedBoundariesLayer />
          <ConflictLayer />
          <WeatherAlertsLayer />
          <ChokepointLayer />
          <RadioStationLayer />
          <HFReceiverLayer />
          <HumanitarianLayers />
          <DisasterLayers />
          <Sentinel2SceneLayer />
          <Cbers4aSceneLayer />
          <VantorEventLayer />
          <MapillaryLayer />
          <TransitNetworkLayer />
          <TransitVehiclesLayer />
          <TrafficFlowLayer />
          <TrafficIncidentsLayer />
          <TrafficSignalsLayer />
          <TransportLayers />
          <GeologyLayer />
          <AstroLayer />
          <ReconLayers />
          <UserPinsLayer />
          <PlotLayer />
          <ImportLayer />
          <ImportPanel />
          <TaiwanAdizLayer />
          <GeoSatLayer />
        <PolarCapLayer />
          <HypsometricLayer />
          <SubsolarLayer />
          <RainPathLayer />
          <RainPathAnalysis />
          <FirmsLayer />
          <OsintRasterLayers />
          <BioDensityLayer />
          <OsintFeedLayers />
          <FeatureLayers />
          <AirspaceLayer />
          <NavaidsLayer />
          <WaypointsLayer />
          <MilitaryAircraftLayer />
          <SatelliteLayer />
          <Satellites3DLayer />
          <Aircraft3DLayer />
          <WindCanvas />
          <OceanCurrentCanvas />
          <WaveCanvas />
          <TideLayer />
          <LightningLayer />
          <SpaceWeatherImpactLayer />
          <WeatherHeatmap />
          <CycloneLayer />
          <AirportsLayer />
          <AirportWeatherLayer />
          <SigmetLayer />
          <PortsLayer />
          <ShipLayer />
          <SearchResultMarker />
          <WaybackDateGrid />
          <DensityGrid />
          <CoverageBuffers />
          <ConflictWarningLayer />
          <ViewshedLayer />
          <NuclearBlastLayer />
          <NuclearCloud3DLayer />
          <EarthquakeLayer />
          <FloodLayer />
          <TsunamiLayer />
          <WildfireLayer />
          <StormLayer />
          <UtilityLayer />
          <AsteroidLayer />
          <AsteroidCloud3DLayer />
          <EvacuationLayer />
          <OoniCountryLayer />
          <AgentFocusLayer />
          <UrbanThermalLayer />
          <ThematicLayer />
          <SiteAnalysisLayer />
          <SiteAnalysisPanel />
          <HistoricalTyphoonLayer />
        </ErrorBoundary>

        <ErrorBoundary variant="layers" label={tx("cameraViewerLabel")}>
          <CameraViewer />
        </ErrorBoundary>

        <LegendBar />
        <StreetviewPanel />
        <UrbanThermalDashboard />
        <MeasureToolbar />
        <PlotPanel />
        <Sidebar />
        <DetailPanel />
        <LoadingIndicator />
        <MediaPlayer />
        <ScaleBar />
        <StatusBar />
        <ReplayTimeline />
        <LayerLoadBanner />
        <NoticeStack />
      </div>
    </MapContext.Provider>
  );
}
