/**
 * 信源与实际消费方的登记表。信源 ID 来自状态接口，消费方 ID 也用于拓扑节点去重。
 * 保留既有信源名作为旧响应和既有调用方的兼容入口。
 */

import type { Language } from "../i18n/types";
import { SERVICE_CONSUMER_TEXT } from "../i18n/catalogs/serviceConsumers";
import { serviceName } from "../i18n/catalogs/serviceNames";
import { STATUS_SOURCE_NAMES } from "../i18n/catalogs/statusSources";

export interface ServiceConsumer {
  id?: keyof typeof SERVICE_CONSUMER_TEXT;
  label: string;
  kind: "layer" | "basemap" | "panel" | "tool";
}

interface ConsumerRef {
  id: keyof typeof SERVICE_CONSUMER_TEXT;
  kind: ServiceConsumer["kind"];
}

export const SERVICE_TOPOLOGY: Record<string, { name: string; consumers: ConsumerRef[] }> = {
  "frankfurter-fx": { name: serviceName("frankfurter-fx", "zh-CN") ?? "", consumers: [
    { id: "economy-global-latest-reference-historical-exchange-rates", kind: "panel" },
  ] },
  "twelvedata-fx": { name: serviceName("twelvedata-fx", "zh-CN") ?? "", consumers: [
    { id: "economy-optional-intraday-foreign-exchange-quotes", kind: "panel" },
  ] },
  "unido-iip": { name: serviceName("unido-iip", "zh-CN") ?? "", consumers: [
    { id: "production-monthly-quarterly-industrial-monitoring", kind: "panel" },
  ] },
  "unido-cip": { name: serviceName("unido-cip", "zh-CN") ?? "", consumers: [
    { id: "production-annual-review-of-industrial-competitiveness", kind: "panel" },
  ] },
  "undp-hdi": { name: serviceName("undp-hdi", "zh-CN") ?? "", consumers: [
    { id: "macro-livelihood-development-and-year-on-year-comparison", kind: "panel" },
    { id: "local-undp-index-data", kind: "tool" },
  ] },
  "world-bank-wgi": { name: serviceName("world-bank-wgi", "zh-CN") ?? "", consumers: [
    { id: "macro-rights-and-governance-research", kind: "panel" },
  ] },
  "owid-political-regimes": { name: serviceName("owid-political-regimes", "zh-CN") ?? "", consumers: [
    { id: "macro-national-political-system-screening", kind: "tool" },
  ] },
  "open-meteo-weather": { name: serviceName("open-meteo-weather", "zh-CN") ?? "", consumers: [
    { id: "weather-wind", kind: "layer" },
    { id: "temperature", kind: "layer" },
    { id: "precipitation", kind: "layer" },
    { id: "cloud-cover", kind: "layer" },
    { id: "pressure", kind: "layer" },
    { id: "disaster-simulation-weather-boost", kind: "tool" },
  ] },
  "rainviewer-radar": { name: serviceName("rainviewer-radar", "zh-CN") ?? "", consumers: [
    { id: "precipitation-radar", kind: "layer" },
  ] },
  "gdacs-alerts": { name: serviceName("gdacs-alerts", "zh-CN") ?? "", consumers: [
    { id: "global-disaster-alerts-internal-aggregation", kind: "tool" },
    { id: "macro-risk-natural-disasters", kind: "panel" },
    { id: "macro-real-time-intelligence-stream-disaster", kind: "panel" },
  ] },
  "usgs-earthquakes": { name: serviceName("usgs-earthquakes", "zh-CN") ?? "", consumers: [
    { id: "earthquakes", kind: "layer" },
    { id: "macro-global-event-background", kind: "panel" },
    { id: "macro-risk-earthquakes", kind: "panel" },
    { id: "macro-real-time-intelligence-stream-earthquakes", kind: "panel" },
  ] },
  "smithsonian-volcanoes": { name: serviceName("smithsonian-volcanoes", "zh-CN") ?? "", consumers: [
    { id: "volcanoes", kind: "layer" },
  ] },
  "adsb-lol-military": { name: serviceName("adsb-lol-military", "zh-CN") ?? "", consumers: [
    { id: "military-aircraft", kind: "layer" },
  ] },
  "un-news": { name: serviceName("un-news", "zh-CN") ?? "", consumers: [
    { id: "macro-real-time-intelligence-stream-news", kind: "panel" },
  ] },
  "al-jazeera": { name: serviceName("al-jazeera", "zh-CN") ?? "", consumers: [
    { id: "macro-real-time-intelligence-stream-news", kind: "panel" },
  ] },
  "hacker-news": { name: serviceName("hacker-news", "zh-CN") ?? "", consumers: [
    { id: "macro-real-time-intelligence-stream-technology", kind: "panel" },
  ] },
  "opensky-flights": { name: serviceName("opensky-flights", "zh-CN") ?? "", consumers: [
    { id: "flights", kind: "layer" },
    { id: "macro-real-time-situation-global-flight-count", kind: "panel" },
  ] },
  "telegeography-cables": { name: serviceName("telegeography-cables", "zh-CN") ?? "", consumers: [
    { id: "submarine-cables", kind: "layer" },
  ] },
  "nasa-gibs": { name: serviceName("nasa-gibs", "zh-CN") ?? "", consumers: [
    { id: "satellite-imagery-modis", kind: "layer" },
    { id: "sea-ice-night-light-etc-gibs-series-layers", kind: "layer" },
  ] },
  "nominatim-search": { name: serviceName("nominatim-search", "zh-CN") ?? "", consumers: [
    { id: "place-name-coordinate-search-box", kind: "tool" },
  ] },
  "photon-search": { name: serviceName("photon-search", "zh-CN") ?? "", consumers: [
    { id: "place-name-coordinate-search-box", kind: "tool" },
  ] },
  "carto-basemap": { name: serviceName("carto-basemap", "zh-CN") ?? "", consumers: [
    { id: "dark-light-voyager-vector-basemaps", kind: "basemap" },
  ] },
  "open-meteo-archive": { name: serviceName("open-meteo-archive", "zh-CN") ?? "", consumers: [
    { id: "disaster-scenario-meteorological-enhancement-historical-scenario", kind: "tool" },
  ] },
  "open-meteo-marine": { name: serviceName("open-meteo-marine", "zh-CN") ?? "", consumers: [
    { id: "ocean-currents", kind: "layer" },
    { id: "waves", kind: "layer" },
  ] },
  "nws-alerts": { name: serviceName("nws-alerts", "zh-CN") ?? "", consumers: [
    { id: "weather-warnings-us-nws", kind: "layer" },
  ] },
  "nasa-eonet": { name: serviceName("nasa-eonet", "zh-CN") ?? "", consumers: [
    { id: "natural-events", kind: "layer" },
    { id: "macro-real-time-intelligence-stream-natural-events", kind: "panel" },
  ] },
  "nasa-firms": { name: serviceName("nasa-firms", "zh-CN") ?? "", consumers: [
    { id: "active-fire-points-firms", kind: "layer" },
  ] },
  "overpass": { name: serviceName("overpass", "zh-CN") ?? "", consumers: [
    { id: "spatial-query-tool", kind: "tool" },
    { id: "3d-road-network", kind: "layer" },
    { id: "buildings-3d", kind: "layer" },
    { id: "disaster-range-osm", kind: "layer" },
    { id: "disaster-scenario-population-facility-exposure-analysis", kind: "tool" },
  ] },
  "osrm-routing": { name: serviceName("osrm-routing", "zh-CN") ?? "", consumers: [
    { id: "route-planning-tool", kind: "tool" },
  ] },
  "rdap": { name: serviceName("rdap", "zh-CN") ?? "", consumers: [
    { id: "recon-toolbox-whois", kind: "tool" },
  ] },
  "ipwho-location": { name: serviceName("ipwho-location", "zh-CN") ?? "", consumers: [
    { id: "recon-toolbox-ip-location", kind: "tool" },
  ] },
  "esri-world-imagery": { name: serviceName("esri-world-imagery", "zh-CN") ?? "", consumers: [
    { id: "satellite-imagery-terrain-shaded-relief-base-map-esri", kind: "basemap" },
  ] },
  "eox-sentinel-cloudless": { name: serviceName("eox-sentinel-cloudless", "zh-CN") ?? "", consumers: [
    { id: "satellite-imagery-cloud-free-composite-basemap", kind: "basemap" },
  ] },
  "gsi-basemap": { name: serviceName("gsi-basemap", "zh-CN") ?? "", consumers: [
    { id: "japan-pale-map-aerial-photo-basemap", kind: "basemap" },
  ] },
  "airplanes-live": { name: serviceName("airplanes-live", "zh-CN") ?? "", consumers: [
    { id: "flight-enhanced-data-source", kind: "layer" },
  ] },
  "vatsim-network": { name: serviceName("vatsim-network", "zh-CN") ?? "", consumers: [
    { id: "atc-panel-controller-position", kind: "panel" },
  ] },
  "liveatc": { name: serviceName("liveatc", "zh-CN") ?? "", consumers: [
    { id: "atc-panel-real-time-control-audio", kind: "panel" },
  ] },
  "radio-browser": { name: serviceName("radio-browser", "zh-CN") ?? "", consumers: [
    { id: "radio", kind: "layer" },
  ] },
  "iptv-org": { name: serviceName("iptv-org", "zh-CN") ?? "", consumers: [
    { id: "broadcast-panel-tv-channels", kind: "panel" },
  ] },
  "gdelt-events": { name: serviceName("gdelt-events", "zh-CN") ?? "", consumers: [
    { id: "global-news-hotspots", kind: "layer" },
    { id: "macro-risks-news-background", kind: "panel" },
    { id: "macro-real-time-intelligence-stream-news", kind: "panel" },
  ] },
  "deepstate-frontlines": { name: serviceName("deepstate-frontlines", "zh-CN") ?? "", consumers: [
    { id: "ukraine-frontline", kind: "layer" },
  ] },
  "ooni-measurements": { name: serviceName("ooni-measurements", "zh-CN") ?? "", consumers: [
    { id: "network-interference-measurement", kind: "layer" },
  ] },
  "imf-portwatch": { name: serviceName("imf-portwatch", "zh-CN") ?? "", consumers: [
    { id: "port-vessels-in-harbor", kind: "layer" },
    { id: "port-disruption-events", kind: "layer" },
    { id: "macro-port-node-localization", kind: "panel" },
  ] },
  "digitraffic-trains": { name: serviceName("digitraffic-trains", "zh-CN") ?? "", consumers: [
    { id: "finnish-trains-real-time", kind: "layer" },
    { id: "traffic-road-sensors", kind: "layer" },
  ] },
  "citybikes": { name: serviceName("citybikes", "zh-CN") ?? "", consumers: [
    { id: "bicycle-sharing", kind: "layer" },
  ] },
  "world-bank-data": { name: serviceName("world-bank-data", "zh-CN") ?? "", consumers: [
    { id: "economic-and-production-country-thematic-maps-year-over", kind: "layer" },
    { id: "economic-panel-world-bank-macro", kind: "panel" },
    { id: "aerospace-ports-and-railways-wdi-index", kind: "panel" },
    { id: "transport-analysis-annual-transport", kind: "panel" },
    { id: "macro-population-change-and-per-capita-gdp", kind: "panel" },
    { id: "macro-living-conditions-comparison", kind: "panel" },
    { id: "production-agriculture-industry-productivity-annual-index", kind: "panel" },
    { id: "macro-global-regional-portrait", kind: "panel" },
    { id: "macro-same-period-comparison-and-multi-region-trends", kind: "panel" },
    { id: "macro-complete-economy-directory-and-income-screening", kind: "tool" },
    { id: "international-organizations-and-cooperation-mechanism-member-portrait", kind: "panel" },
  ] },
  "nasa-donki": { name: serviceName("nasa-donki", "zh-CN") ?? "", consumers: [
    { id: "solar-event-historical-archive", kind: "panel" },
  ] },
  "noaa-swpc-solar-cycle": { name: serviceName("noaa-swpc-solar-cycle", "zh-CN") ?? "", consumers: [
    { id: "solar-activity-cycle-analysis", kind: "panel" },
  ] },
  "noaa-swpc-solar-wind": { name: serviceName("noaa-swpc-solar-wind", "zh-CN") ?? "", consumers: [
    { id: "real-time-solar-wind-observation-and-analysis", kind: "panel" },
  ] },
  "noaa-swpc-magnetic-field": { name: serviceName("noaa-swpc-magnetic-field", "zh-CN") ?? "", consumers: [
    { id: "real-time-interplanetary-magnetic-field-analysis", kind: "panel" },
  ] },
  "nasa-omni": { name: serviceName("nasa-omni", "zh-CN") ?? "", consumers: [
    { id: "annual-solar-wind-and-high-speed-interval-analysis", kind: "panel" },
  ] },
  "nasa-power-day": { name: serviceName("nasa-power-day", "zh-CN") ?? "", consumers: [
    { id: "solar-insolation-and-historical-irradiance", kind: "panel" },
  ] },
  "celestrak": { name: serviceName("celestrak", "zh-CN") ?? "", consumers: [
    { id: "orbital-spacecraft", kind: "layer" },
  ] },
  "the-space-devs": { name: serviceName("the-space-devs", "zh-CN") ?? "", consumers: [
    { id: "upcoming-launches", kind: "layer" },
  ] },
  "fred": { name: serviceName("fred", "zh-CN") ?? "", consumers: [
    { id: "economic-panel-us-macro-indicators-nasdaq-composite-index", kind: "panel" },
  ] },
  "gadm-boundaries": { name: serviceName("gadm-boundaries", "zh-CN") ?? "", consumers: [
    { id: "administrative-division-inquiry", kind: "panel" },
  ] },
  "worldpop-population": { name: serviceName("worldpop-population", "zh-CN") ?? "", consumers: [
    { id: "population-data-panel", kind: "panel" },
  ] },
  "us-census": { name: serviceName("us-census", "zh-CN") ?? "", consumers: [
    { id: "american-census-panel", kind: "panel" },
  ] },
  "ghsl-settlements": { name: serviceName("ghsl-settlements", "zh-CN") ?? "", consumers: [
    { id: "population-and-built-up-area-data", kind: "panel" },
  ] },
  "arcgis-active-cyclones": { name: serviceName("arcgis-active-cyclones", "zh-CN") ?? "", consumers: [
    { id: "active-cyclones", kind: "layer" },
  ] },
  "emodnet-argo": { name: serviceName("emodnet-argo", "zh-CN") ?? "", consumers: [
    { id: "argo-float-panel", kind: "panel" },
  ] },
  "usgs-hydrology": { name: serviceName("usgs-hydrology", "zh-CN") ?? "", consumers: [
    { id: "hydrological-monitoring-panel", kind: "panel" },
  ] },
  "gbif-biodiversity": { name: serviceName("gbif-biodiversity", "zh-CN") ?? "", consumers: [
    { id: "biodiversity-panel", kind: "panel" },
    { id: "categorized-browsing-and-drilling-biodiversity-panel", kind: "panel" },
    { id: "iucn-red-list-badge-biodiversity-panel-via-gbif", kind: "panel" },
    { id: "species-images-and-licenses-biodiversity-panel", kind: "panel" },
    { id: "occurrence-record-facet-statistics-biodiversity-panel", kind: "panel" },
    { id: "observation-density-tile-layer-gbif-density-map", kind: "layer" },
    { id: "right-click-nearby-species-query", kind: "tool" },
  ] },
  "gbif-redlist": { name: serviceName("gbif-redlist", "zh-CN") ?? "", consumers: [
    { id: "iucn-threatened-badge-biodiversity-panel", kind: "panel" },
  ] },
  "gbif-media": { name: serviceName("gbif-media", "zh-CN") ?? "", consumers: [
    { id: "species-images-biodiversity-panel", kind: "panel" },
  ] },
  "gbif-occurrence-facets": { name: serviceName("gbif-occurrence-facets", "zh-CN") ?? "", consumers: [
    { id: "distribution-statistics-biodiversity-panel", kind: "panel" },
  ] },
  "gbif-density-tiles": { name: serviceName("gbif-density-tiles", "zh-CN") ?? "", consumers: [
    { id: "gbif-observation-density-layer", kind: "layer" },
  ] },
  "obis-occurrences": { name: serviceName("obis-occurrences", "zh-CN") ?? "", consumers: [
    { id: "biodiversity-panel-marine-obis-subpage-occurrence-record-search", kind: "panel" },
  ] },
  "inat-observations": { name: serviceName("inat-observations", "zh-CN") ?? "", consumers: [
    { id: "biodiversity-panel-citizen-science-inat-subpage-observation-search", kind: "panel" },
  ] },
  "inat-distribution": { name: serviceName("inat-distribution", "zh-CN") ?? "", consumers: [
    { id: "biological-panel-overview-home-taxon-distribution-bar-chart", kind: "panel" },
  ] },
  "worms-register": { name: serviceName("worms-register", "zh-CN") ?? "", consumers: [
    { id: "biological-panel-obis-subpage-scientific-name-status-verification", kind: "panel" },
  ] },
  "unlocode": { name: serviceName("unlocode", "zh-CN") ?? "", consumers: [
    { id: "port-and-city-code-lookup", kind: "panel" },
  ] },
  "awc-weather": { name: serviceName("awc-weather", "zh-CN") ?? "", consumers: [
    { id: "airport-metar-taf", kind: "panel" },
  ] },
  "eurocontrol-airports": { name: serviceName("eurocontrol-airports", "zh-CN") ?? "", consumers: [
    { id: "airport-operations-statistics", kind: "panel" },
  ] },
  "ucdp-events": { name: serviceName("ucdp-events", "zh-CN") ?? "", consumers: [
    { id: "conflict-history-lookup", kind: "panel" },
  ] },
  "digitraffic-ais": { name: serviceName("digitraffic-ais", "zh-CN") ?? "", consumers: [
    { id: "finnish-ship-ais", kind: "layer" },
  ] },
  "noaa-ndbc": { name: serviceName("noaa-ndbc", "zh-CN") ?? "", consumers: [
    { id: "ocean-buoy-observations", kind: "panel" },
  ] },
  "eurostat": { name: serviceName("eurostat", "zh-CN") ?? "", consumers: [
    { id: "european-port-statistics", kind: "panel" },
  ] },
  "unctad-connectivity": { name: serviceName("unctad-connectivity", "zh-CN") ?? "", consumers: [
    { id: "maritime-connectivity-panel", kind: "panel" },
  ] },
  "aisstream": { name: serviceName("aisstream", "zh-CN") ?? "", consumers: [
    { id: "ship-ais", kind: "layer" },
    { id: "macro-real-time-situation-global-ship-count", kind: "panel" },
  ] },
  "maptiler": { name: serviceName("maptiler", "zh-CN") ?? "", consumers: [
    { id: "maptiler-basemaps", kind: "basemap" },
    { id: "terrain-contour", kind: "layer" },
  ] },
  "openaq": { name: serviceName("openaq", "zh-CN") ?? "", consumers: [
    { id: "measured-air-quality-panel", kind: "panel" },
  ] },
  "opencage": { name: serviceName("opencage", "zh-CN") ?? "", consumers: [
    { id: "location-search-and-reverse-coding", kind: "tool" },
  ] },
  "geonames": { name: serviceName("geonames", "zh-CN") ?? "", consumers: [
    { id: "location-search", kind: "tool" },
    { id: "nearby-settlements-and-place-name-details", kind: "panel" },
  ] },
  "adsbdb-aircraft": { name: serviceName("adsbdb-aircraft", "zh-CN") ?? "", consumers: [
    { id: "aircraft", kind: "panel" },
  ] },
  "ourairports": { name: serviceName("ourairports", "zh-CN") ?? "", consumers: [
    { id: "global-airports", kind: "layer" },
  ] },
  "ourairports-navaids": { name: serviceName("ourairports-navaids", "zh-CN") ?? "", consumers: [
    { id: "vor-dme-ndb-search-and-location", kind: "panel" },
    { id: "global-navigation-aids-beacons", kind: "layer" },
  ] },
  "eurostat-airports": { name: serviceName("eurostat-airports", "zh-CN") ?? "", consumers: [
    { id: "airport-monthly-passenger-and-cargo-traffic-and-commercial", kind: "panel" },
  ] },
  "eurostat-ports": { name: serviceName("eurostat-ports", "zh-CN") ?? "", consumers: [
    { id: "port-quarterly-teu-and-vessel-calls", kind: "panel" },
  ] },
  "unctad-fleet": { name: serviceName("unctad-fleet", "zh-CN") ?? "", consumers: [
    { id: "number-and-tonnage-of-registered-merchant-ships", kind: "panel" },
  ] },
  "unctad-port-performance": { name: serviceName("unctad-port-performance", "zh-CN") ?? "", consumers: [
    { id: "annual-median-time-in-port-for-economies", kind: "panel" },
  ] },
  "nga-ports": { name: serviceName("nga-ports", "zh-CN") ?? "", consumers: [
    { id: "global-ports", kind: "layer" },
  ] },
  "ovapi-transit": { name: serviceName("ovapi-transit", "zh-CN") ?? "", consumers: [
    { id: "real-time-position-of-dutch-public-transport", kind: "layer" },
  ] },
  "digitraffic-road-sensors": { name: serviceName("digitraffic-road-sensors", "zh-CN") ?? "", consumers: [
    { id: "traffic-road-sensors", kind: "layer" },
  ] },
  "open-meteo-air-quality": { name: serviceName("open-meteo-air-quality", "zh-CN") ?? "", consumers: [
    { id: "air-quality", kind: "layer" },
  ] },
  "open-meteo-flood": { name: serviceName("open-meteo-flood", "zh-CN") ?? "", consumers: [
    { id: "river-flow-and-flood-analysis", kind: "tool" },
  ] },
  "noaa-tides": { name: serviceName("noaa-tides", "zh-CN") ?? "", consumers: [
    { id: "tide-stations-and-tide-observations", kind: "panel" },
  ] },
  "live-cloud-maps": { name: serviceName("live-cloud-maps", "zh-CN") ?? "", consumers: [
    { id: "cesium-cloud-layer", kind: "layer" },
  ] },
  "open-meteo-elevation": { name: serviceName("open-meteo-elevation", "zh-CN") ?? "", consumers: [
    { id: "site-analysis-slope-aspect-earthwork", kind: "tool" },
    { id: "region-elevation-export-and-terrain-profile", kind: "tool" },
  ] },
  "aws-terrarium": { name: serviceName("aws-terrarium", "zh-CN") ?? "", consumers: [
    { id: "3d-terrain", kind: "layer" },
    { id: "cesium-flight-simulation-terrain-rollback", kind: "tool" },
    { id: "disaster-simulation-terrain-calculation", kind: "tool" },
  ] },
  "mapterhorn": { name: serviceName("mapterhorn", "zh-CN") ?? "", consumers: [
    { id: "disaster-simulation-terrain-calculation", kind: "tool" },
    { id: "cesium-flight-simulation-terrain-check", kind: "tool" },
  ] },
  "macrostrat": { name: serviceName("macrostrat", "zh-CN") ?? "", consumers: [
    { id: "geological-map", kind: "layer" },
    { id: "geological-query-at-location", kind: "tool" },
  ] },
  "natural-earth": { name: serviceName("natural-earth", "zh-CN") ?? "", consumers: [
    { id: "country-boundaries-and-physical-geography", kind: "layer" },
    { id: "macro-workspace-map", kind: "panel" },
  ] },
  "wikidata": { name: serviceName("wikidata", "zh-CN") ?? "", consumers: [
    { id: "aviation-and-maritime-accidents", kind: "layer" },
  ] },
  "wikimedia-commons": { name: serviceName("wikimedia-commons", "zh-CN") ?? "", consumers: [
    { id: "browse-and-download-online-photos", kind: "panel" },
  ] },
  "osmand-photos": { name: serviceName("osmand-photos", "zh-CN") ?? "", consumers: [
    { id: "browse-and-download-online-photos", kind: "panel" },
  ] },
  "plateau-buildings": { name: serviceName("plateau-buildings", "zh-CN") ?? "", consumers: [
    { id: "plateau-japanese-buildings", kind: "layer" },
  ] },
  "us-treasury-fiscaldata": { name: serviceName("us-treasury-fiscaldata", "zh-CN") ?? "", consumers: [
    { id: "economy-panel-us-fiscal-data", kind: "panel" },
  ] },
  "un-comtrade": { name: serviceName("un-comtrade", "zh-CN") ?? "", consumers: [
    { id: "economy-panel-international-trade", kind: "panel" },
  ] },
  "uk-carbon-intensity": { name: serviceName("uk-carbon-intensity", "zh-CN") ?? "", consumers: [
    { id: "uk-electricity-carbon-intensity", kind: "panel" },
  ] },
  "owid-energy": { name: serviceName("owid-energy", "zh-CN") ?? "", consumers: [
    { id: "energy-statistics", kind: "panel" },
  ] },
  "wri-power-plants": { name: serviceName("wri-power-plants", "zh-CN") ?? "", consumers: [
    { id: "global-power-plants", kind: "layer" },
  ] },
  "who-outbreaks": { name: serviceName("who-outbreaks", "zh-CN") ?? "", consumers: [
    { id: "disease-outbreaks", kind: "layer" },
    { id: "macro-risks-disease-reports", kind: "panel" },
    { id: "macro-live-feed-health", kind: "panel" },
  ] },
  "opensanctions-ofac": { name: serviceName("opensanctions-ofac", "zh-CN") ?? "", consumers: [
    { id: "sanctions-list-search", kind: "tool" },
  ] },
  "median-monitor": { name: serviceName("median-monitor", "zh-CN") ?? "", consumers: [
    { id: "taiwan-air-activity-reports", kind: "layer" },
  ] },
  "element84-stac": { name: serviceName("element84-stac", "zh-CN") ?? "", consumers: [
    { id: "sentinel-imagery-search", kind: "panel" },
  ] },
  "inpe-cbers": { name: serviceName("inpe-cbers", "zh-CN") ?? "", consumers: [
    { id: "cbers-imagery-search", kind: "panel" },
  ] },
  "vantor-disaster-imagery": { name: serviceName("vantor-disaster-imagery", "zh-CN") ?? "", consumers: [
    { id: "open-disaster-imagery", kind: "layer" },
  ] },
  "kiwisdr": { name: serviceName("kiwisdr", "zh-CN") ?? "", consumers: [
    { id: "hf-receiver", kind: "panel" },
  ] },
  "openstreetmap-tiles": { name: serviceName("openstreetmap-tiles", "zh-CN") ?? "", consumers: [
    { id: "openstreetmap-standard", kind: "basemap" },
  ] },
  "esri-wayback": { name: serviceName("esri-wayback", "zh-CN") ?? "", consumers: [
    { id: "historical-satellite-imagery", kind: "basemap" },
  ] },
  "openweather-tiles": { name: serviceName("openweather-tiles", "zh-CN") ?? "", consumers: [
    { id: "weather-tile-overlay", kind: "layer" },
  ] },
  "acled-events": { name: serviceName("acled-events", "zh-CN") ?? "", consumers: [
    { id: "armed-conflict-events", kind: "layer" },
    { id: "macro-risk-conflict-events", kind: "panel" },
  ] },
  "reliefweb": { name: serviceName("reliefweb", "zh-CN") ?? "", consumers: [
    { id: "humanitarian-disasters", kind: "layer" },
  ] },
  "eia-energy": { name: serviceName("eia-energy", "zh-CN") ?? "", consumers: [
    { id: "energy-prices-and-power-statistics", kind: "panel" },
  ] },
  "bing-maps": { name: serviceName("bing-maps", "zh-CN") ?? "", consumers: [
    { id: "bing-satellite-basemap", kind: "basemap" },
  ] },
  "tomtom-traffic": { name: serviceName("tomtom-traffic", "zh-CN") ?? "", consumers: [
    { id: "traffic-congestion-and-accidents", kind: "layer" },
  ] },
  "transitland": { name: serviceName("transitland", "zh-CN") ?? "", consumers: [
    { id: "global-public-transport-search", kind: "panel" },
  ] },
  "mapillary": { name: serviceName("mapillary", "zh-CN") ?? "", consumers: [
    { id: "street-view-coverage-and-browsing", kind: "layer" },
  ] },
  "nvd": { name: serviceName("nvd", "zh-CN") ?? "", consumers: [
    { id: "recon-vulnerability-search", kind: "tool" },
    { id: "macro-real-time-intelligence-stream-vulnerability-threats", kind: "panel" },
  ] },
  "cisa-kev": { name: serviceName("cisa-kev", "zh-CN") ?? "", consumers: [
    { id: "cyber-threat-posture-kev-directory", kind: "panel" },
    { id: "macro-real-time-intelligence-stream-vulnerability-threats", kind: "panel" },
  ] },
  "abusech-botnet": { name: serviceName("abusech-botnet", "zh-CN") ?? "", consumers: [
    { id: "botnet-c2-layer", kind: "layer" },
  ] },
  "tianditu-boundaries": { name: serviceName("tianditu-boundaries", "zh-CN") ?? "", consumers: [
    { id: "administrative-boundaries", kind: "layer" },
    { id: "satellite-imagery-basemap-domestic-gcj-02-offset", kind: "basemap" },
  ] },
  "opensky-oauth": { name: serviceName("opensky-oauth", "zh-CN") ?? "", consumers: [
    { id: "airport-departures-and-arrivals", kind: "panel" },
  ] },
  "shoutcast": { name: serviceName("shoutcast", "zh-CN") ?? "", consumers: [
    { id: "radio", kind: "panel" },
  ] },
  "eox-sentinel-cesium": { name: serviceName("eox-sentinel-cesium", "zh-CN") ?? "", consumers: [
    { id: "cesium-combined-satellite-basemap", kind: "basemap" },
  ] },
  "marine-regions": { name: serviceName("marine-regions", "zh-CN") ?? "", consumers: [
    { id: "maritime-boundary-eez", kind: "layer" },
  ] },
  "openinframap": { name: serviceName("openinframap", "zh-CN") ?? "", consumers: [
    { id: "electric-grid-pipelines-and-infrastructure", kind: "layer" },
  ] },
  "openrailwaymap": { name: serviceName("openrailwaymap", "zh-CN") ?? "", consumers: [
    { id: "railway-network", kind: "layer" },
  ] },
  "openseamap": { name: serviceName("openseamap", "zh-CN") ?? "", consumers: [
    { id: "nautical-charts-and-beacons", kind: "layer" },
  ] },
  "osm2world": { name: serviceName("osm2world", "zh-CN") ?? "", consumers: [
    { id: "osm2world-central-european-buildings", kind: "layer" },
  ] },
  "osm-3d-repository": { name: serviceName("osm-3d-repository", "zh-CN") ?? "", consumers: [
    { id: "osm-3d-models", kind: "layer" },
  ] },
  "nasa-power-climate": { name: serviceName("nasa-power-climate", "zh-CN") ?? "", consumers: [
    { id: "renewable-energy-resource-query", kind: "panel" },
  ] },
  "global-solar-atlas": { name: serviceName("global-solar-atlas", "zh-CN") ?? "", consumers: [
    { id: "renewable-energy-resource-query", kind: "panel" },
  ] },
  "ioda-outages": { name: serviceName("ioda-outages", "zh-CN") ?? "", consumers: [
    { id: "network-outage-events", kind: "layer" },
    { id: "macro-real-time-intelligence-stream-disconnected", kind: "panel" },
  ] },
  "tfl-cameras": { name: serviceName("tfl-cameras", "zh-CN") ?? "", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "wsdot-cameras": { name: serviceName("wsdot-cameras", "zh-CN") ?? "", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "singapore-cameras": { name: serviceName("singapore-cameras", "zh-CN") ?? "", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "ndw-cameras": { name: serviceName("ndw-cameras", "zh-CN") ?? "", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "taiwan-cameras": { name: serviceName("taiwan-cameras", "zh-CN") ?? "", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "nzta-cameras": { name: serviceName("nzta-cameras", "zh-CN") ?? "", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "odot-cameras": { name: serviceName("odot-cameras", "zh-CN") ?? "", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "hong-kong-cameras": { name: serviceName("hong-kong-cameras", "zh-CN") ?? "", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "caltrans-cameras": { name: serviceName("caltrans-cameras", "zh-CN") ?? "", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "nsw-cameras": { name: serviceName("nsw-cameras", "zh-CN") ?? "", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "ontario-cameras": { name: serviceName("ontario-cameras", "zh-CN") ?? "", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "drivebc-cameras": { name: serviceName("drivebc-cameras", "zh-CN") ?? "", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
  "calgary-cameras": { name: serviceName("calgary-cameras", "zh-CN") ?? "", consumers: [
    { id: "public-cameras", kind: "layer" },
  ] },
};

const RECEIVER_CONSUMERS: Record<string, ConsumerRef> = {
  "local-adsb": { id: "local-sdr-ads-b", kind: "layer" },
  "local-ais": { id: "local-ais-receiver", kind: "layer" },
};

export const SERVICE_CONSUMERS: Record<string, ServiceConsumer[]> = Object.fromEntries(
  Object.values(SERVICE_TOPOLOGY).map(({ name, consumers }) => [
    name, consumers.map(({ id, kind }) => ({ label: SERVICE_CONSUMER_TEXT[id]["zh-CN"], kind })),
  ]),
);

/**
 * 本地接收站显示名的前缀（形如「本地 AIS · 」，含分隔符与空格），
 * 直接取自状态信源目录里 {{name}} 之前的固定部分，避免在这里硬编码中文。
 */
const receiverPrefix = (id: keyof typeof STATUS_SOURCE_NAMES): string =>
  STATUS_SOURCE_NAMES[id]["zh-CN"].split("{{")[0];

export function consumersForService(name: string): ServiceConsumer[] {
  const receiver = name.startsWith(receiverPrefix("local-adsb")) ? RECEIVER_CONSUMERS["local-adsb"]
    : name.startsWith(receiverPrefix("local-ais")) ? RECEIVER_CONSUMERS["local-ais"] : undefined;
  if (receiver) return [{ label: SERVICE_CONSUMER_TEXT[receiver.id]["zh-CN"], kind: receiver.kind }];
  return SERVICE_CONSUMERS[name] ?? [];
}

export function localizedServiceConsumers(
  service: { id: string; label_id?: string },
  language: Language,
): ServiceConsumer[] {
  const receiver = service.label_id ? RECEIVER_CONSUMERS[service.label_id] : undefined;
  const refs = receiver ? [receiver] : SERVICE_TOPOLOGY[service.id]?.consumers ?? [];
  return refs.map(({ id, kind }) => ({ id, kind, label: SERVICE_CONSUMER_TEXT[id][language] }));
}
