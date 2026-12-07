# GGIP — Global Geospatial Intelligence Platform

**Global Geospatial Intelligence Platform**

[简体中文](README.md) | [English](README.en.md) | [日本語](README.ja.md)

[![Live Demo](https://img.shields.io/badge/Live%20Demo-ggip.dpdns.org-2ea44f?logo=cloudflarepages&logoColor=white)](https://ggip.dpdns.org) [![Microsoft Store](https://img.shields.io/badge/Microsoft%20Store-GGIP-0078D4?logo=data:image/svg%2Bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0iI2ZmZiI%2BPHBhdGggZD0iTTIgMmg5LjV2OS41SDJ6TTEyLjUgMkgyMnY5LjVoLTkuNXpNMiAxMi41aDkuNVYyMkgyek0xMi41IDEyLjVIMjJWMjJoLTkuNXoiLz48L3N2Zz4%3D)](https://apps.microsoft.com/detail/9N6HH77N1RQT) [![GitHub stars](https://img.shields.io/github/stars/pwu2775-dev/Global-Geospatial-Intelligence-Platform?style=flat&logo=github)](https://github.com/pwu2775-dev/Global-Geospatial-Intelligence-Platform) [![License](https://img.shields.io/badge/license-GPLv3-blue)](LICENSE)

[![MapLibre](https://img.shields.io/badge/MapLibre-2D%20%2F%20globe-396CB2?logo=maplibre&logoColor=white)](https://maplibre.org) [![CesiumJS](https://img.shields.io/badge/CesiumJS-3D%20Earth-6DADDF?logo=cesium&logoColor=white)](https://cesium.com/platform/cesiumjs/) [![FastAPI](https://img.shields.io/badge/FastAPI-backend-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com) [![OSINT](https://img.shields.io/badge/OSINT-open%20data-444)](https://github.com/topics/osint) [![MCP](https://img.shields.io/badge/MCP-AI%20agents-8A2BE2)](https://modelcontextprotocol.io) [![Languages](https://img.shields.io/badge/UI-简体中文%20%2F%20English%20%2F%20日本語-orange)](#)

![GGIP: HUD interface and layer breakdown (Mount Fuji / Tokyo Bay, actual screenshot)](docs/images/readme-hero.jpg)

A geospatial situational awareness and visualization platform based on global open data sources. It presents real-time aviation, maritime, transport, weather and ocean, energy infrastructure, space, open-source intelligence (OSINT), cyber intelligence (RECON), and broadcast/TV information across multiple domains in a near-black, military-grade interface, all overlaid on a unified 2D map, 3D Earth, and solar system view.

## Highlights

- **Three workspaces with handoff between perspectives**: MapLibre 2D / globe map (100+ layers); Cesium 3D Earth (terrain, 3D building tiles, real-time aircraft / vessels / spacecraft, realistic day/night, clouds and atmosphere, simulated flight); Solar System workspace (local DE440 ephemeris, ~100 celestial bodies, official spacecraft models, space weather).
- **Multi-domain real-time data**: flights and ATC, AIS vessels, roads and public transit, weather and climate, power grid and energy, economy and macro indicators, biodiversity, space launches and on-orbit objects, cyber intelligence, broadcast and TV.
- **Simulation and analysis**: nuclear strike, earthquake, flood, tsunami, wildfire, storm, and personnel evacuation simulations; slope / cut-and-fill, viewshed, raindrop flow path, urban thermal environment, area profiling, and regional data export.
- **Honest data presentation**: every metric is labeled with its source, reporting period, and coverage; missing values are shown as “—” or “Unavailable”, never treated as 0.
- **Trilingual interface** (Simplified Chinese / English / 日本語); core features run without an account, and some layers require free API keys.
- **Real-time news**: official RSS feeds from ~108 publishers (news agencies, mainstream media, official institutions, think tanks, including Chinese and Japanese sources), cross-source clustering, and ranking by “how many sources reported it”.
- **Built-in AI assistant**: chat directly in the panel; the model calls the platform’s own data tools (news article text, map, weather, disasters, etc.) and pushes conclusions back to the map; supports Anthropic and any OpenAI-compatible service (including local Ollama / LM Studio), with 14 preset providers.
- **AI agent integration**: built-in MCP server providing 20 semantic tools, so external agents can use the same capabilities.

## Screenshots

All screenshots below are actual 1920×1080 captures (2026-11-28).

| | |
|---|---|
| ![Cesium 3D Earth: East Asia at dusk, realistic day/night and clouds](docs/images/shot-cesium-dusk.jpg) | ![Cesium 3D Earth: night lights over China, Japan, and Korea with the terminator](docs/images/shot-cesium-night-lights.jpg) |
| **3D Earth** · Global high-resolution satellite basemap + realistic day/night (following current time) and clouds | **3D Earth** · City lights on the night side, with the dusk atmospheric edge on the left |
| ![Cesium 3D Earth: Africa and Middle East in daylight](docs/images/shot-cesium-day.jpg) | ![Cesium 3D Earth: 3D terrain around Mount Everest](docs/images/shot-cesium-everest.jpg) |
| **3D Earth** · Day side (Sahara, Arabian Peninsula, East Africa) | **3D Earth** · 3D terrain around Mount Everest, Sentinel-2 cloudless imagery |
| ![Map: multi-layer overlay at the Strait of Gibraltar](docs/images/shot-gibraltar-strait.jpg) | ![Map: 3D buildings and transport in Lower Manhattan, New York](docs/images/shot-nyc-3d.jpg) |
| **Map** · Strait of Gibraltar: terrain, vessels, routes, airspace, power grid, and other layers overlaid | **Map** · Nighttime 3D buildings in Lower Manhattan, subway and bus stops, ferries |
| ![2D map: real-time AIS vessels in the Singapore Strait](docs/images/shot-maritime-singapore.jpg) | ![Solar System workspace: Saturn and satellite orbits](docs/images/shot-solar-saturn.jpg) |
| **Map** · Real-time AIS vessels in the Singapore Strait (colored by vessel type) and shipping routes | **Solar System workspace** · Saturn, rings, and satellite orbits, local DE440 ephemeris, draggable timeline |

![Solar System workspace: solar system overview, Kuiper Belt, and Halley's Comet](docs/images/shot-solar-overview.jpg)

**Solar System workspace** · Overview: planetary and spacecraft orbits, Kuiper Belt, heliopause reference line; on the right are Halley's Comet details (JPL SBDB orbit, next perihelion, associated meteor showers, and historical returns)

---

## Overview

GGIP is a self-hosted web application that aggregates dozens of open data sources and presents multi-domain situational awareness in real time on an interactive global map (with globe projection support and Google Earth-like navigation). The backend provides cached data proxies and spatial queries via FastAPI, while the frontend renders 100+ dynamic layers with MapLibre GL JS 5 (including native custom WebGL layers) and also provides a mutually exclusive **Cesium 3D Earth workspace** and **Solar System workspace** (see below). The UI supports **Simplified Chinese / English / 日本語** (default matched to browser language, switchable at any time; see “Multilingual” below), has a military/intelligence-system style, and runs core features without any third-party account (some advanced layers require free API keys).

- Frontend: `http://localhost:5173`
- Backend API and docs: `http://localhost:8000/docs`

---
## Features

**Landing page**
- A situational-briefing-style home page with no login functionality; the “Data Sources & Coverage” subpage lists, by domain, all open data sources actually integrated by this project and their coverage / authorization requirements / known limitations (kept consistent with the “Data Sources” section of this document, not duplicated), and the brand mark reuses the project’s existing official icon (`public/ggip-favicon.svg`)
- Home page stats show real-time “Tracked flights / Tracked vessels / On-orbit spacecraft / Available layers / External upstream data sources”: the last item is the number of currently reachable external sources / total in status probing (excluding internal AIS streams and local receivers; “unknown” is not counted; refreshed every minute); when an API is unreachable it shows “—” instead of making up a number

**Basemaps and map interaction**
- The list shows actual product names, providers, and source links; with a MapTiler key, vector items correspond to MapTiler Streets / Voyager, and without a key they correspond to CARTO. Esri World Imagery is always available.
- **Global HD Satellite · EOX + Esri (MapLibre)**: distant views use the Sentinel-2 cloudless 2024 cloud-free composite, Esri World Imagery fades in at levels 6–9, and from level 9 onward the near view fully shows Esri; actual clarity and capture date vary by region. EOX 2024 is CC BY-NC-SA 4.0, and source and license are shown with the basemap attribution.
- Esri satellite requests in both MapLibre and Cesium return 404 for missing tiles instead of gray placeholder images; both engines automatically load valid parent tiles, so when you keep zooming in they show existing imagery and do not fabricate higher-resolution detail.
- Multiple basemap switching: CARTO Dark / Positron, ESRI satellite imagery, ESRI terrain, OSM standard,
  plus two key-free high-quality satellite sources — **Sentinel-2 cloudless composite** (EOX, ~10m resolution, non-commercial) and
  **NASA GIBS near-real-time true color** (includes real clouds, updated daily); with a MapTiler key there are also HD satellite/terrain
  (supports configuring multiple keys separated by commas for polling; if one fails / quota is exhausted it automatically switches to the next or falls back to free basemaps);
  **Bing Maps satellite imagery** (Microsoft, requires a free key, backend proxy converts quadkey tile addresses);
  **Tianditu imagery (satellite)** (National Geomatics Center of China, requires `TIANDITU_API_KEY`, proxied by backend and key not sent to browser;
  **within mainland China it uses GCJ-02 offset, with a systematic offset of about 300–500 m relative to WGS-84 basemaps, usually no offset outside China**, clearly marked in the UI, no tile-level correction)
- **Historical satellite imagery** (Esri Wayback, ~195+ historical release batches, with actual capture date annotated per tile where possible)
- **OpenHistoricalMap historical basemap**: after selecting it in the basemap list, adjust the Common Era year with year controls (default 1900): slider (finer ticks toward the right, allowing fine adjustment for modern times), a directly editable year box, −100/−10/−1/+1/+10/+100 stepping, and common eras (500/1000/1500/1800/1900/2000); dragging or clicking takes effect immediately, no “Apply” needed. When this basemap is enabled, a **timeline** also floats at the bottom of the map (ticks, ±1/±10 stepping, year input), sharing the same year as the sidebar. The year is saved with basemap preferences; historical feature coverage varies by region and era. The search box can switch to the “OpenHistoricalMap (historical)” search source for **historical spatial search** (results show the feature’s existence period; selecting one automatically switches to that basemap and jumps to the start year of that period), and the right-click menu “External maps” can also open the current location and year on the OpenHistoricalMap website.
- **Multi-basemap overlay**: raster basemaps can be overlaid in any number at the same time (“+Overlay” chip on the card, overlay 1/2… indicates layer order),
  each with its own 0–100% opacity, and the raster base layer also has base opacity; vector style basemaps can only be used as the base layer
  (MapLibre single-style constraint, explicitly stated in UI); configuration is persisted, and overlay layers are automatically restored after switching the base layer.
  **Road-network raster overlay editions** (CARTO Dark / Positron / Voyager): ordinary vector road-network basemaps cannot be overlaid with adjustable transparency,
  so same-source rastertiles raster editions are provided, which can be overlaid on satellite imagery to adjust “overlay N opacity” separately (not as sharp when zoomed as vector, only for transparent overlay).
  Typical use: vector road-network base layer + satellite imagery overlay at 60% blend
- 2D planar and 3D globe projection; Google Earth-like navigation (right-drag to zoom, hold middle button to rotate/pitch)
- **Interaction performance (2026-11 measured diagnosis)**: this project has many layers (measured sample: 78 toggled layers → 258 style layers ×
  ~21 visible tiles ≈ 5.5k draw calls/frame), the bottleneck is “layer count × tile count” rather than pixel fill (canvas resolution reduction,
  pixel ratio reduction, tile cache all ineffective; hiding all application layers is what drops it to 1/3). Low-risk optimizations already done: idempotent layer reconcile
  (no repeated setData/setPaintProperty when data/style unchanged), short-coordinate cache for click-hit underlay queries, reduced starfield redraw frequency
  (no extra redraw triggered during dragging). A “auto-hide labels/hillshade/raster overlays during interaction” load-reduction scheme was tried; measured single-frame
  dropped 30~40%, but every gesture caused visible layer flicker and full-map re-render (including out-of-viewport tiles), 3D terrain contours disappeared during dragging,
  and perceived experience was worse, so it was fully rolled back.
- **Loading delay after viewport changes (2026-11-09 measured tuning)**: the culprit behind “large blank tiles take a long time after changing viewport” was not the main basemap
  (MapTiler vector tiles hit cache), but Tianditu boundary/satellite tiles proxied through the backend (1–13s per tile, and still re-requested after panning back)
  and third-party free tile servers (OpenRailwayMap/OpenSeaMap, etc.). Done: ① Tianditu/Bing tile proxy adds server-side LRU memory cache (4096 tiles, 24h long TTL + 404 negative cache 5min) + shared connection pool, repeat access
  <10ms (measured same tile 0.24s → 0.003s); ② airport layer runway/taxiway details reuse the main basemap’s MapTiler v3 vector
  source, no longer creating a separate source for the same tiles.json (previously the entire tile set was downloaded+parsed twice for each new viewport); ③ when 3D terrain hillshade exists,
  2D hillshade automatically yields (cold-start measurement: with both on, every zoom-level change pulled an entire AWS DEM tile pyramid for 2D hillshade,
  122 tiles across two zoom levels ≈ half of all tile traffic, plus one extra full-screen per-pixel hillshade per frame; 2D-only unaffected, auto-restores when 3D is turned off).
  Known structural overhead still unresolved: ① fixed rendering cost of 5.5k draw calls per frame; ② click hit-testing (MapLibre `queryRenderedFeatures`
  takes 150–320ms in a single pass over 65–78 layers); both require layer-scale refactoring (feature merging / custom indexing) to fundamentally solve
- **One-click “Google Earth mode”**: 3D globe + satellite imagery + 3D terrain + atmospheric glow / starfield / terminator combination;
  atmospheric glow, starfield (Milky Way orientation/color temperature/twinkle), and twilight band each have independent toggles in “Appearance → 3D effects”
- **Cesium 3D Earth workspace**: a 3D Earth view alongside MapLibre 2D map and Solar System, providing terrain, 3D building tiles, real-time aircraft / vessels / spacecraft,
  realistic day/night and night lights, clouds and atmospheric scattering, surface lat/lon grid, local ADS-B / AIS receivers, and simulated flight (see items at the start of “Cesium” below for details).
  Enter via sidebar “View mode” → “3D Cesium” or the top-left “2D Map / 3D Earth / Solar System” switch bar; **mutually exclusive** with the MapLibre workspace (only one engine mounted at a time,
  returns to MapLibre after refresh; “Back to 2D” at top switches back, camera handed off both ways including pitch/heading). CesiumJS is pinned to 1.146.0, no Cesium ion.
  Already integrated: basemaps (Esri dark/light gray, streets, satellite, and OSM; CARTO raster tiles currently return placeholders, so Esri approximations are used in 3D), **3D terrain** (Terrarium elevation lat/lon tiles,
  source data Mapterhorn z12, covering both poles), **PLATEAU / OSM2World 3D Tiles**, **aircraft** (real altitude + vertical drop line, click reuses right-side detail panel), **on-orbit spacecraft** (SGP4 propagation + selected orbit track).
  Heights are unified to ellipsoid height: terrain and aircraft altitude plus EGM96 geoid undulation (about +37 m in Tokyo), otherwise buildings float. Starfield is benchmarked against NASA Eyes on the Solar System, **using no starfield images**:
  real HYG star catalog (~100k stars, of which ~26k not dimmer than magnitude 7.5 are drawn as sharp points by magnitude/color index, Milky Way diffuse glow is computed from star catalog density, no dark dust lanes);
  distant **clouds** (global cloud map from EUMETSAT satellite data, updated every 3 hours, shown only at global view and faded out when zooming in, benchmarked against Google Earth) and the **Sun body** each have toggles.
  Sun position moves with real time by default; the scene uses system clock, and a static foreground view refreshes celestial position about every 30 seconds, syncing directly to current time when returning from background.
  The Sun uses a compact bright white disk with slight glow, with extra bloom turned off to reduce yellow-green blobs and exaggerated starbursts.
  **Surface lat/lon grid** is optional (panel “Reference grid” → “Lat/lon grid”, spacing 30°/15°/10°/5°/1°, same style as Moon/Mars surface in Solar System workspace):
  polylines are drawn as terrain-clamped primitives following terrain relief, lat/lon labels are marked only on the side facing the camera, toggle and spacing are persisted in settings.
  Cesium and MapLibre save basemap selections separately; Cesium uses an independent default basemap on first entry. When 2D sources fail, a fallback basemap may be shown temporarily; returning to 2D retries the saved selection.
  Interaction is aligned with 2D MapLibre “3D globe mode”: mouse wheel zoom follows Google Earth measured behavior (×0.8 per notch, ~145 ms easing, point under cursor stays fixed, view does not skew),
  **double-click to zoom in one level / Shift+double-click to zoom out**, keyboard (arrow keys pan, Shift+arrow keys rotate/pitch, +/- zoom), **right-click opens the same context menu**
  (3D hides pin/nearby features/raindrop flow items that depend on map layers), right-drag zoom, middle-drag tilt. There is an independent “3D Layers & Basemap” panel inside 3D; **other layers are only available in 2D**.
  Known limitations: raster basemaps blur before sharpening when zooming in (Google Earth uses vectors, so no blur); pressure altitude is not corrected by local pressure; polar imagery uses Natural Earth II / solid-color padding, with seams against the basemap;
  2D analysis tools (measure/box statistics/simulation, etc.) are not available inside 3D.
- Real-time Sun-position terminator (night hemisphere darkened, with twilight band), **solar subpoint** (the location where the Sun is currently at zenith, including a 24-hour subsolar track,
  click to view declination and distance from tropics; client-side astronomical calculation, accuracy ~0.1°, updated every 30 seconds), graticule / UTM / MGRS military grid
  (all three customizable and persisted: graticule spacing auto or fixed 30°–0.05°, label format degrees-minutes / decimal / DMS, MGRS level auto or forced 100km/10km/1km,
  line color/width/opacity/label toggle/label color/font size/label opacity independently per grid, “Coordinate reference system → Grid tuning” in layer panel)
- **Raindrop flow path** (“Terrain” layer group): right-click any land location on the map → “Where does the raindrop flow”, one raindrop follows the steepest-descent direction along DEM (D8, crossing depressions via lowest saddle)
  all the way to sea or inland basin; when it hits an OSM river (≤80 m) it snaps onto it and follows the river downstream along the network (referencing USGS River Runner’s “downhill into river network then follow network downstream” idea),
  no longer thrown onto the bank by DEM in flat river networks; sea entry is verified with OSM coastline within 5 km. Computation shows a **progress bar** (fetch elevation → trace flow path → rivers/lakes → administrative areas, path grows on map in real time during tracing), and after completion pops up
  an **analysis floating window**: flow length/drop/average and steepest slope/sinuosity, elevation profile along route (hover linked to map), **water bodies passed** (OSM named rivers/streams/canals and
  lakes/reservoirs/ponds, including flow interval and confluence order), administrative areas passed (Nominatim), slope class and elevation band proportions, **hydrological characteristics** (GloFAS river discharge along the way / 3-day average / forecast peak, sea surface temperature at estuary; river water temperature has no open global data, not provided), and can be saved as a plotted path with one click.
  DEM defaults to AWS Terrarium (~30 m); when the landing point has Mapterhorn high-precision coverage (probe z13 tile, Japan/Europe/parts of US), it is used (512 px, ~10 m or finer), automatically falls back to AWS when leaving coverage and notes it; in mainland China both are ~30 m with no improvement; does not include urban pipe networks/canals/dams, for illustration only; water bodies are inferred from nearest named features, large lake (polygon relation) not included
- **Hypsometric tint terrain** (“Terrain” layer group): elevation-colored bands (classic terrain / grayscale / high-contrast palettes, optional seafloor coloring,
  adjustable opacity), MapLibre native `color-relief` + elevation source: defaults to AWS Terrain Tiles, automatically switches to **Mapterhorn** high-precision coverage when present in view (Japan/Europe/parts of US, zoom ≥ 11), panel can switch to “AWS only”. **Mutually exclusive** with land cover / 10 m land cover / NDVI / satellite true color /
  geostationary cloud imagery (full-image coloring occludes each other, turning one on automatically turns off the others; also effective when restoring saved layer state), complementary with hillshade / 3D terrain /
  contours and can be enabled together
- **Top-bar followed cities (MapLibre)**: 52 domestic and international cities available, up to 6 followed; shows local real-time clock and latest weather, click to locate, hover to expand for detailed weather. Cards use corresponding city real landmark photos with dark gradients, uniformly filled at equal ratio without panning black edges; photos load only when expanded, [author, source, and license list](frontend/public/media/cities/PHOTO-CREDITS.md) retained with project. Supports search, unfollow, and hide, choices saved locally. Clock updates every second and handles daylight saving time, weather refreshes every 5 minutes, weather polling pauses in background, does not change map layer settings.
- **Location inspector online photos (MapLibre)**: after clicking the map you can expand Wikipedia/Wikimedia Commons photos from the same source as OsmAnd, browse by 2/5/20 km nearby range or associated places, default max 60; supports thumbnails/left-right key image switching, image zoom and drag, original image download, author/license/source info, and an independently draggable and resizable gallery floating window. After closing the right sidebar or clicking another location, the gallery still retains the original location. Photos may be historical images or illustrations, not representing current on-site conditions; original image proxy limit is 32 MB, larger images can be obtained from the source page.
- **Time zone features**: click any location to view local real-time card; time zone boundary layer (colored by UTC offset);
  international date line
- **Administrative boundary reference layers** (off by default): national borders / province-state borders (Natural Earth); South China Sea disputed claim lines
  (neutral reference · classic nine-dash line, labeling claimant rather than official boundary determination, 2023 newly added segment east of Taiwan currently missing);
  Tianditu official boundary annotations (current official standard of National Geomatics Center of China, not a neutral reference, requires server-side key configuration);
  maritime boundaries (Exclusive Economic Zone EEZ boundary lines, Marine Regions/VLIZ, CC BY 4.0, no key required)
- **Cesium workspace control layout** (consistent with Solar System workspace): top-left “2D Map / 3D Earth / Solar System” switch bar; top-right vertical toolbar concentrates “Layers & Basemap” “Local ADS-B / AIS connection settings” “Sun & Space Weather” “Simulated flight” and zoom in / zoom out / north up / nadir; left layer panel can be collapsed and remembers state; simulated flight settings floating window avoids toolbar by default.
- **Cesium interaction feedback**: hovering over Earth shows grab cursor, dragging shows grabbing cursor; while middle button is held a surface rotation pivot ring is shown and disappears on release. Top-right provides zoom in, zoom out, north up, and nadir; layer panel is scrollable and collapsible by group. Wheel, keyboard, and navigation buttons share cancelable animations; mouse down takes over immediately, reverse scrolling no longer consumes old-direction momentum first; near-ground zoom uses visible surface height at the start of the operation as a stable reference.
- **Macro workspace**: left “Macro” opens global overview and a moderately sized independent window by default (max 1120×740), can be manually enlarged, fullscreened, dragged, and resized, with adaptive internal fonts. Overview/regions/compare/trends/watch/organizations/risk/livelihood/real-time nine pages use real WDI global and country indicators, preserving units and reporting periods; supports explicit “Global overview”, common-year comparison, historical trends, favorites, and CSV export. Charts reuse ChartFrame/Tip/ticks and themes from urban thermal and climate menus, supporting hover precise reading, fixed reporting period linkage, drag brushing, keyboard navigation, chart/data table switching, and country drill-down; region directory extended to World Bank official 217 countries and economies and global entry; full SVG flags from flag-icons. Trends support up to five regions on the same indicator curve, shared hover and data table, common-year baseline and raw value export; organizations page supports EU, NATO, APEC, BRICS, ASEAN, SCO, G7, Gulf Cooperation Council eight organizations and cooperation mechanisms, with real flags/emblems, members, and same-year economic and population statistics; G7 EU participation info listed separately to avoid double counting, partial coverage shows subtotals. Some actual pages were checked; after user requested stop, later adjustments were code-checked only. Added GDP per capita, crude birth/death rates, same-year birth/death count estimates, and national railway passenger/freight turnover and line length; grouped by economy, population, and collapsible transport. Economy menu expanded in sync, analysis transport page supports on-demand annual transport query and export. See [implementation and verification record](docs/macro-workspace-2026-10-13.md), [population and transport extension and source survey](docs/macro-population-transport-extension-2026-10-13.md), and [full directory, multi-region trends, and organizations](docs/macro-global-trends-organizations-2026-10-13.md), [organization expansion notes](docs/macro-organizations-expansion-2026-10-13.md). Candidate sources, methods, and licenses for livelihood and rights indices are in [research notes](docs/livelihood-civil-human-rights-sources-2026-10-13.md); political regime research classification has been integrated for country filtering, other indices follow specific adapter notes.
- **Macro new Health / Technology / Education domain subpages** (metric cards + mini trends + map linkage): Health 10 items (physician/nursing/bed density, health expenditure %GDP and per capita, out-of-pocket share, UHC index, DPT/measles immunization rate, under-5 mortality), Technology 8 items (internet penetration, mobile/broadband subscriptions, R&D %GDP, resident patent applications, high-tech exports, ICT import/export share), Education 9 items (government education spending %GDP, adult literacy, primary/secondary/tertiary gross enrollment, pupil-teacher ratio, out-of-school children share, primary/lower secondary completion rate); all are World Bank WDI official series (UIS/ITU/WHO/patent agency caliber relayed, no key), each card carries its own reporting period and caliber note (missing not written as 0, directional indicators note “lower is better”, patents are applications not grants). **Map linkage**: any indicator can one-click color a country thematic map (choropleth year taken from that indicator’s own reporting period, click country to select, Shift+ to compare, fill/dot two modes), Education has no equivalent event layer so only thematic linkage; Health/Technology subpages include corresponding event layer one-click toggles (WHO outbreak bulletins / ReliefWeb; OONI / IODA outages / botnet C2), indicator and event calibers are independent and read separately. Card mini trends are annual series for that indicator from 2010 onward (missing years break line), same visual as real-time page. See [planning document](docs/health-tech-expansion-plan-2026-10-26.md).
- **Macro risk and country filtering**: risk page reuses ACLED, WHO, GDACS, USGS, GDELT, supports country/global, recent window, evidence filtering, interactive time distribution, original text and map drill-down and research report export; retains failure, stale cache, and spatial/temporal coverage info. Country filtering supports continent, World Bank income group, V-Dem/OWID political regime classification (with source and year) and organization membership, linked to region selection and compare/trend candidates. See [feature and method notes](docs/macro-risk-country-filters-production-2026-10-13.md).
- **Livelihood and governance**: completed an independent livelihood page on top of unfinished UNDP implementation, providing HDI/IHDI, GNI, life and education components, and World Bank living conditions and four WGI standardized governance research indicators. UNDP updated to 2025 HDR (observations through 2023, GNI in 2021 PPP USD); supports dynamic years, interactive trends, 2–5 country common-year comparison, 90% uncertainty intervals, and complete raw CSV. See [completion notes](docs/livelihood-governance-completion-2026-10-14.md).
- **Real-time macro situation** (subpage after “Regions”): **rolling digital numbers (rolling transition on update) + each indicator has its own mini trend** — ① second-level: online flights in global/given scope (OpenSky global ADS-B aggregation), online vessels (AISStream); ② minute-level: 24h M4.5+ earthquakes, active tropical cyclones, active fire hotspots (needs key), 24h outage country count, open disaster events; ③ **intra-day**: NASDAQ Composite (FRED daily close), US Treasury average interest rate (FiscalData, monthly as-is labeled), US federal debt, WTI/Brent crude (EIA, needs key), known exploited vulnerabilities count (CISA KEV). Second/minute indicators each carry an in-session mini trend (missing breaks line, no longer a big chart taking full panel) and fixed color per indicator; day indicators carry daily change and recent N-day mini trend (ultra-large numbers like 40 trillion debt use compact “trillion/hundred million” display, exact value in hover tip); numeric changes use rAF easing to roll from old to new value (first screen and missing values do not roll, follows system “reduce motion” setting); supports “Global / Current viewport / Custom bbox” scope switching and sampling interval (off/10s/30s/60s). **Real-time intelligence feed**: synthesizes news (GDELT machine-filtered + UN News / Al Jazeera / Hacker News RSS), disasters (GDACS), health (WHO disease outbreak bulletins), natural events (NASA EONET), earthquakes (USGS), outages (IODA), vulnerability threats (CISA KEV + NVD) into a reverse-chronological timeline, filterable by category (news/tech/disaster/health/natural/earthquake/outage/vulnerability) and 6h–3d time window, entries with coordinates can be located with one click; **news is machine-filtered and not manually verified, time windows differ by source (low-frequency sources 7–30 days), source failure/rate limiting is labeled as-is (GDELT rate limiting shows “rate limited” not “no events”)**. **Honest caliber: observed values are not total (targets received by global station network at this moment, not true total), minute/day sources are not filtered by scope, day indicators labeled with their reporting dates not real-time quotes, failure shows “Unavailable”, unconfigured shows “Not configured”, never treat null as 0.**
- **Production menu**: agriculture, industry, and productivity three categories with 18 WDI annual indicators, supporting full country directory, historical charts, same-year cross-country comparison, raw data export, and independent large screen; industry also has UNIDO monthly/quarterly industrial production index and annual competitiveness statistics. Country thematic map syncs indicator, country, year, and comparison list. [Data source research](docs/production-source-research-2026-10-14.md).
- **Existing aviation/maritime source expansion**: economy page World Bank adds aviation passengers/takeoffs/freight turnover, port TEU indicators; aviation traffic adds Eurostat single-airport monthly/quarterly/annual passenger/cargo and commercial passenger flight queries, aviation adds OurAirports “navaids” search and locate; maritime statistics adds Eurostat single-port quarterly TEU/ship calls, UNCTAD registered merchant fleet count/DWT/GT and economy annual in-port time median. Queries load on demand, missing shown as —, clearly stating annual/monthly/quarterly, units, and update lag; status list and topology add 5 new product endpoints in sync. See [expansion notes](docs/existing-source-expansion-2026-10-13.md).
- **Service status and topology**: status menu registers 72 extended public source probes and 19 types of authenticated source registrations, covering GeoNames, online photos, terrain, cloud imagery, nautical/rail/power grid, traffic cameras, energy, and imagery search and other existing features; unconfigured/disabled/not-yet-received data sources are shown in gray status, not mixed into outage statistics. Local ADS-B/AIS status only reads existing snapshots. Full topology supports bidirectional hover and keyboard focus: highlights related sources, consumers, and all connecting lines, dims unrelated items. Normal public probes cache 5 minutes, normal authenticated probes cache 10 minutes to control quota. See [source status notes](docs/status-source-coverage-2026-10-13.md).
- **Cesium atmosphere and flight fixes (2026-10-14)**: global sky per-pixel scattering, unified Sun/ground/model atmospheric lighting, reduced murky halo near ground; unified rendering path above and below 800 km, reduced yellow hard edge formed by stacked surface scattering in low orbit. Cloud layer fixed loading failure caused by material template deep-copying image. Flight changed to surrounding-region DEM cache and preloading ahead, normal turns no longer trigger 8°/1.8 s pause; near-ground/predicted-track risk is warning only, actual moving segment contacting surface stops, no longer using surrounding highest peak plus 80 m as forced stop line; first frame time earlier than continue button time no longer reports “invalid time”, visible-window stutter only does limited catch-up computation; seabed negative elevation no longer places airborne start below sea level; assisted mouse control targets attitude, avoiding continuous roll. Can unlock roll limit via L or panel toggle for continuous full roll with mouse/keyboard; FOV customizable to 30°–110° before takeoff and during flight, restored on exit. Missing ocean tiles fall back to existing AWS Terrarium, unknown terrain still not treated as sea level. Browser checks performed, user also completed manual flight verification; see [fix and acceptance record](docs/cesium-atmosphere-browser-qa-2026-10-14.md).
- **Sidebar new “Biology” panel (GBIF biodiversity)**: taxon suggestion (scientific/common name keyword; **GBIF suggest only matches scientific names, on zero hits backend automatically falls back to full-text search**, frontend honestly notes candidates came from common name/full-text match, not authoritative catalog), taxon detail (rank chain, naming info, `numDescendants` and vernacular tags from various parties), direct child taxa stepwise drill-down (breadcrumb back); selected taxon can **directly search its global occurrence records** (record count reflects sampling intensity, does not represent complete distribution; `count=-1` shows “not precisely counted”, no coordinates shows “no coordinates”, not written as 0). Deep-dive batch: detail card adds **IUCN Red List threatened status badge** (relayed via GBIF from official Red List, most groups not assessed — missing honestly shown as “not included”, strictly distinguished from failure), **species images** (copyright/license shown per item, if publisher did not label license honestly noted), **distribution statistics facets** (country Top10 / year / month inline bars, noted as reflecting sampling intensity not species count), occurrence record row **click directly locates on map** (no coordinates does not fly, 0,0 flies as legal); map adds **GBIF observation density tile layer** (api.gbif.org/v2/map no key, biology panel selected taxon auto-parameterizes, unselected = all species, layer notes “record density ≠ species abundance”); map **right-click “Query nearby species · GBIF”** (50 km radius occurrence search, row “View details” matches backbone by scientific name then jumps to sidebar biology panel, match failure honestly noted). **Biology panel second batch (subtabbed)**: panel top now split into “Overview / Taxonomy · GBIF / Marine · OBIS / Citizen Science · iNat” four subtabs (default lands on **Overview**), first visit mounts subtab, then stays resident switching preserves state. **Overview home** directly shows global macro data: GBIF occurrence record count and dataset count, OBIS marine record count, iNaturalist observation count and species count total five KPIs, and iNat 13 major biological groups horizontal bar chart in descending observation count (aggregated by `/api/v1/bio/stats`, no key, overall cache 6 hours, groups 24 hours); also provides three data source entry cards, 6 empirically stable species quick entries (tiger/giant panda/blue whale/great white shark/tuna genus/green sea turtle) one-click drill-down, GBIF observation density layer toggle and right-click “nearby species” operation guide. **Record counts reflect sampling effort and data contribution, not equal to total species count or true biodiversity**, three databases’ calibers not comparable to each other; single source failure shows that metric as “—” and marks “source unavailable”, **not written as 0**. **Marine · OBIS subtab** searches marine species occurrence records (no key, `total` upstream exact total; **marine sampling bias extremely strong, more records ≠ more species**; environment sentinel fields not carried out, `flags` quality hints returned as-is; each item can locally expand **WoRMS scientific name status** — accepted name/synonym reason/current valid name, AphiaID no record honestly noted). **Citizen Science · iNat subtab** searches iNaturalist observations (**quality_grade research/needs_id/casual is community consensus grading, not official authority, shown per item**; threatened species return officially obscured public coordinates and marked “coordinates obscured”; unselected license honestly shown as “all rights reserved”; thumbnail load failure shows placeholder not pretending valid image). Complete occurrence record filtering by country/time/region is still in “Analysis Panel / Biodiversity Observations”. See [API overview](README.md#api-端点总览).
- **Sun & Space Weather / Solar Analysis**: aerospace adds an independent resizable analysis window, weather, energy, and Cesium provide related entries. Includes NOAA primary probe real-time solar wind/density/Bt/Bz, NASA OMNI historical solar wind and custom high-speed intervals, DONKI historical CME / flare / high-speed stream / geomagnetic storm / shock / energetic particle catalogs, historical sunspot number and F10.7 cycle, and point-site astronomical day length, solar altitude, and NASA POWER historical daily total irradiance. Reuses existing interactive charts, timeline sparsely shows date/time by window width, hover keeps full time; supports year, threshold/level, month and text filtering, raw records, CSV and map location; solar calculation, irradiance model, solar wind observation, and official event catalog are labeled separately. Status and topology add 6 new product nodes. See [solar data notes and verification](docs/solar-space-weather-2026-10-21.md).
- **Cesium realistic day/night**: by default calculates solar illumination, terminator boundary, and day/night regions by system current time, static view updates every 30 seconds; by default only night side shows NASA Black Marble (2016 historical composite image, not representing real-time lights). Night lights or realistic day/night can be turned off independently; in non-realistic mode keeps original camera-upper-left display lighting and atmospheric dark edge, and provides “Edge shadow” toggle. Settings persisted independently, does not change MapLibre basemap or layers. Cloud map loaded via same-origin proxy (fallback to origin on failure), fixed-source proxy cache 2 hours, frontend refreshes every 3 hours; failure retries every minute, panel shows loading status. Visibility update moved before draw-command generation to avoid on-demand rendering missing first frame; cloud material no longer repeatedly stacks Phong lighting.
- **Cesium 3D satellite basemap**: far-mid view is EOX “Sentinel-2 cloudless 2024” 10 m cloudless mosaic (uniform tone), gradually overlays Esri World Imagery as camera height drops from 400 km to 150 km (sharper in urban areas), far view does not load this near-view imagery; EOX 2024 license is CC BY-NC-SA 4.0, see [official note](https://eox.at/2025/03/sentinel-2-cloudless-2024/).
- **Cesium 3D available layers** (other layers only available in 2D): aircraft, vessels (AIS), on-orbit spacecraft, terrain and buildings, earthquake/volcano/aviation accident/shipwreck/port/airport point features, national borders (ground-clamped), maritime boundaries, active fire hotspots/night lights/sea ice imagery, clouds and Sun body; point features do not depth-test and are culled by horizon to avoid being embedded in terrain
- **Land transport topic page**: includes overview, public transit, passenger, freight, and road network subtabs; view annual indicators, trends, and country distribution by country or continent, and link to thematic map. Eurostat provides European domestic/international rail passenger and road, rail freight, transport mode share, and motorway and electrified railway length and other categorized statistics; World Bank Africa road indicators come from Africa Development Indicators which stopped updating in 2013. Public transit reuses Transitland GTFS network (needs key), Netherlands OVapi and Finland Digitraffic real-time vehicle layers; coverage and missing status disclosed separately, vehicle type not inferred when missing.
- **Aviation / Maritime pages** (sidebar original “Flights” “Ships” pages renamed and expanded): aviation page includes real-time flights, local SDR receiver, global traffic (OpenSky aggregation, uneven coverage), airport browse and search (OurAirports: opens listing global top 50 “popular” airports, can filter by type/country/scheduled service/IATA multi-dimension and continue loading), **aviation weather** (each station observed flight category and active SIGMET hazard areas, with map toggles), aviation accident search;
  maritime page includes real-time vessels, global overview, shipping chokepoint traffic and port search (PortWatch/IMF), shipwreck search. Accident records come from Wikidata notable accidents, not official database, not representing all accidents; map has corresponding
  “Aviation accident records” “Shipwreck records” layers (off by default)
- **Local SDR ADS-B / AIS receivers**: in “Aviation → Local SDR” “Maritime → Local AIS” quickly add LAN receivers, supporting connection test, refresh interval, enable/disable, source status and target locate; Cesium also has connection settings reusing existing floating window. Reads readsb/dump1090 `aircraft.json` or AIS `ships.json`, provides Windows SBS/TCP, NMEA/UDP bridge scripts and no-hardware DEMO. Two local layers off by default, deduplicated with public data by ICAO/MMSI, expired/disconnected targets removed; hardware reception not yet field-tested. See [receiver deployment and API docs](docs/local-receivers.md).
- **Map right-click menu**: right-click any surface point pops up — add pin (locally persisted annotation, deletable), query weather at point,
  query nearby features (fixed-radius statistics of currently rendered features), view and copy coordinates (decimal degrees / DMS /
  MGRS / UTM four formats), **search this location** (hover to expand Google/Bing/Baidu search for coordinates),
  **open in other maps** (hover to expand Google Maps/Tencent Maps/Baidu Maps; Tencent uses GCJ-02, Baidu uses
  BD-09, coordinate correction applied, will not offset tens to hundreds of meters like passing WGS84 directly); left-click blank area
  opens **location inspector** (coordinates, local time, view weather, local broadcast/TV)
- Fine professional scale bar, legend bar, measurement tools (distance / area / population density estimate / route planning (driving · walking ·
  cycling) / terrain profile), spatial range query (rectangle/circle/polygon), density/coverage and other analysis tools
- **Tactical plotting** (topmost button in toolbar): military symbols (APP-6 / MIL-STD-2525D, milsymbol rendering, friendly/hostile/neutral/unknown ×
  17 branch/aircraft/vessel types, echelon company to division), arrowed/dashed paths, polygon selection (adjustable fill), text annotations; when selected can change label/
  note/color, military symbols and text draggable, path and polygon vertices draggable to move, drag midpoint to insert, double-click to delete; feature show/hide/delete, local persistence,
  GeoJSON import/export; measure distance/area/population estimate/route planning/terrain profile results can be “Save as plot” in reading bar with one click.
     Population estimate uses uniform density rough estimate by density tier (sparse/moderate/dense); after selecting area (double-click to finish) it also pulls OSM
     settlement population in area as “local reference” (listed alongside density estimate, not mixed; when many settlements lack population tag, estimated by rank and honestly labeled)
- **High-resolution imagery mosaic export**: rectangle drag or polygon point selection (click to add vertex, double-click to finish) two selection modes,
  checks selected area coverage from max zoom level by selected source (Esri satellite imagery / Esri historical imagery Wayback / Bing satellite imagery / Sentinel-2 cloudless
  composite / Japan GSI aerial photo), automatically steps down level by level on missing tiles and recalculates actual output size, pure frontend stitching;
  polygon selection cropped by shape (PNG transparent, JPEG background fill), rectangle selection cropped precisely by selected range;
  single-file safe size limit 8192×8192 pixels, auto-splits into multiple blocks by tile grid and packages as ZIP when exceeded
  (inner blocks seamless, only four outer edges cropped by exact selection, includes thumbnail preview and a static HTML viewer
  that can be opened directly in browser to seamlessly view the full large image), no longer “larger selection means cannot export”,
  and no longer leaves users with a pile of scattered images; before export gives tile count/output pixels/size
  estimate and block count hint, only blocks when total tile count too large (over 50,000 tiles)
  Export panel clearly states requested/actual level and resolution reduction ratio, filename and ZIP notes record actual level, does not pass off low-level upscale as HD. Esri export requests disable gray missing-image placeholder, Esri/Wayback uniformly read real HTTP missing status via restricted backend proxy, avoiding downgrade failure caused by off-site 404 missing CORS headers; historical release batches can be selected independently; internal missing tiles found during stitching also trigger whole-image downgrade retry, network/403/CORS errors reported separately, no longer generating blank successful files. See [coverage check fix record](docs/mosaic-coverage-fallback-2026-10-15.md).
- **Regional data export**: same rectangle drag/polygon point selection as high-res imagery mosaic, exports professional GIS
  files for that area — ① elevation data: Open-Meteo (SRTM base ~90m resolution) batch elevation grid, exported as
  ESRI ASCII Grid (.asc), polygon selection cropped by shape (grid points outside shape written as NODATA);
  ② road network, ③ administrative boundaries: both based on OpenStreetMap (Overpass API, reusing existing restricted query channel),
  exported as GeoJSON + KML dual format, labeled with feature count and file size; three export types non-blocking, can be
  triggered separately; selection span over 3° blocked with hint to shrink range
- **File import (GeoJSON / road network, etc.)**: import external GeoJSON files as manageable layers — supports
  Point/MultiPoint/LineString/MultiLineString/Polygon/MultiPolygon/GeometryCollection
  (Multi* automatically split into multiple atomic features, preserving properties per item). After import can **adjust** (show/hide/rename/color/
  line width/fill/point radius/color by property field/text label field), **view** (click feature popup shows fields,
  can locate to layer extent), **configure** (layer list management, delete/rename), data stored only in local browser
  (localStorage, oversized files exceeding quota will honestly warn they may be lost after refresh). Entry at bottom-left map
  “+ Import GeoJSON / road network” floating button, layer toggle in “Annotation” group “Imported data” item.
- **AI Agent integration (MCP)**: independent MCP server process (`mcp_server/`, stdio transport), exposing platform
  data capabilities to external AI Agents for cross-domain situational analysis. Deliberately **not doing “one endpoint one tool” full mapping**
  (150 tools would fill Agent context and significantly degrade its tool-selection accuracy), instead converging into a few semantic tools +
  dynamic capability catalog: Agent first calls `ggip_capabilities` to get a concise list of 155 layers, then uses
  `ggip_describe_layer` to read a single layer’s full parameters and known limitations on demand, and finally uses 6 data-fetching tools
  (features/conflicts/disasters/weather/moving targets/place names) to fetch by `layer_id`, plus one stats tool
   `ggip_get_stats` to read aggregation endpoints (real-time macro situation `macro.live`, real-time intelligence feed `macro.live_feed`,
   biology overview `geography.bio_stats`, CISA KEV `hazards.kev`, latest CVE `hazards.recent_cve`, and in the news domain headlines `news.headlines`, multi-source reports of same event `news.story`, article text `news.article`).
   Total **20 tools**, `tools/list`
  serialization only ~16 KB. Besides data fetching there are also: terrain/path/restricted OSM queries, historical tracks and playback, seven simulation types,
  cross-domain situational snapshot `ggip_region_snapshot` (fans out multiple data domains concurrently in one call, **disclosing per-domain
  ok/partial/failed/skipped and reasons** — “fetch failed” must never be read as “there is no such event in this area”),
  geometric proximity scan of hazard sources and exposed elements `ggip_risk_scan`, regional data export, and **reverse control**
  `ggip_focus_map`: Agent pushes analysis conclusions back to platform map (fly to region, overlay annotations), annotations clearly marked in
  “Agent” panel and on map as “Agent-generated · not platform-measured”. Backend itself has no auth, so token gate,
  per-token isolated calls and external source quotas, tool-group authorization (unauthorized tools **do not appear in tools/list at all**)
  all land in MCP layer; all returns go through unified envelope, honestly disclosing data source, timeliness, truncation and degradation, and marking
  sources containing external free text as `untrusted_external`
- **Real-time news** (sidebar “News” tab + map layer “News (aggregated by country)”): source catalog `backend/app/data/news_sources.json`
  contains ~108 publisher **official RSS** feeds, grouped into agencies/general, economy, conflict, official institutions, think tanks, Chinese, Japanese, and Google News aggregation groups,
  each source labeled with trust tier (tier 1–4) and whether it is official/state-backed media. Backend fetch uses ETag conditional requests, per-source time budget and failure cooldown; single-source failure is honestly labeled,
  not masquerading as “no news”; **cross-source clustering** by title similarity, `cluster_size` is the number of different sources reporting the same event. Top-bar bell also has a “Top stories” column,
  events reported by multiple sources ranked first, alert score also gets bonus by corroborating source count (+7 per extra source, capped at 21). Clustering is heuristic, may miss merges or mis-merge.
- **Built-in AI assistant** (“Agent” panel → Chat): no need to manually configure external MCP clients anymore. Backend directly calls the same batch of `mcp_server`
  tools in-process (still going through token, tool-group authorization and quota gates), replies streamed via SSE, including thinking process, tool call details, Markdown tables;
  model can query news and **read article text** (`news.article`: fetches original web page by entry id and extracts body text, does not accept arbitrary URLs, checks each hop to avoid accessing intranet;
  when paywalled or anti-crawl sites cannot be extracted it gives other sources of the same event), query weather/disaster and other data, and use `ggip_focus_map` to fly map to relevant location.
  Each message includes user local timezone and current time. Model connections configured in “Keys” panel: Anthropic native protocol or any **OpenAI-compatible** interface,
  presets for OpenAI / DeepSeek / Qwen / Kimi / Zhipu / Volcengine Ark / SiliconFlow / OpenRouter / Gemini / Groq / Ollama / LM Studio
  and 14 providers total, can one-click pull model list and test tool calling; keys stored only in local backend data directory, UI shows only masked preview.
  News panel also has “AI World Brief / Country Brief”: hands current top stories to model for summary and labels each item with source number, titles treated as untrusted external text in isolation.
- **Selected-area regional profile**: box-select any range, statistics on type diversity, spatial dispersion, quadrant
  distribution, and cross-source proximity relationships of currently rendered features
- **OSM instant query** (sidebar “OSM” panel, benchmarked against overpass-turbo): choose preset (40+ category presets: hospital/school/gas station/charging station/bus stop/restaurant/supermarket/park/lake/power tower/communication tower etc., covering medical emergency, transport, policing/security, education/culture, daily commerce, nature/outdoor, energy facilities, public facilities, sports/leisure, building footprints) or edit Overpass QL yourself, instantly query any OSM features in current viewport, results land on map (`{{bbox}}` auto-replaced with current viewport); hit features **can be zoom-located to result bounding box**, export **GeoJSON / KML** dual format (truncation honestly labeled); **multi-mirror parallel speedup** (first mirror to return responds instantly, slow/timeout mirrors marked “not awaited” rather than waited for, honestly disclosing each mirror status); **query history** (local localStorage, one-click rerun/delete/clear)
- Place name search and reverse geocoding (Nominatim proxy)
- **Multi-source place aggregation search**: concurrently queries Nominatim (OSM) + Photon (OSM) + GeoNames + OpenCage, results deduplicated, sorted by relevance, each source status transparent; supports “Auto” aggregation and single-source switching; result rows show source badges
- **Historical spatial search**: when search box source dropdown selects “OpenHistoricalMap (historical)” it queries OpenHistoricalMap’s own Nominatim deployment (backend `/places/search-historical`), returning historical place names, regimes, and administrative areas, with feature validity period attached (e.g. Constantinople `0330 – 1929`); not merged into default “Auto” aggregation, to avoid mixing historical names into daily search.
- Right-click external services menu: supports Google / Bing / Baidu / Yandex / DuckDuckGo search, and Google Maps, Tencent Maps, Baidu Maps, Apple Maps, Google Earth, OpenStreetMap, OpenHistoricalMap (with current historical year) and Yandex Maps location; uses corresponding service original icons on the left of text, Tencent and Baidu jumps retain coordinate conversion, icon sources recorded in `frontend/public/media/services/`.
- **Historical track playback**: bottom timeline, replay aircraft (about 45 min rolling window) and vessel (about 1 hour)
  historical positions — server-side in-memory recording, no database required; play/pause, 1×/2×/8× speed, drag cursor;
  replayable ranges of the two sources take union, real-time polling automatically yields during playback, immediately restores on exit

**Aviation**
- Real-time flights (ADS-B / OpenSky), click to view aircraft type, heading, altitude, speed;
  aircraft detail enhancement (adsbdb: photo / full aircraft type name / registered operator)
- **Observed aviation weather** (NOAA/NWS AWC, no key): airport detail adds “Aviation weather (observed)” block — flight category
  (VFR/MVFR/IFR/LIFR) badge, METAR raw message, temperature/dew point, wind direction/speed, visibility, clouds, sea-level pressure,
  and explicitly gives **observation time** (shows the station observation time, not request time) and TAF raw text; stations where upstream did not give category
  only write “upstream did not provide flight category”, **do not infer by visibility/ceiling yourself**; station not in reporting list and upstream fetch failure are
  two different prompts, neither shown as “weather is good”. Two layers off by default: **Airport observed flight category** (about 5,200
  METAR reporting stations worldwide colored by category, backend pulls one 261 KB full snapshot every 10 minutes, so **complete at any zoom level**,
  stations without category not drawn) and **Global SIGMET hazard areas** (active hazard-area polygons, colored by volcanic ash/thunderstorm/turbulence/icing/
  tropical cyclone; rings not explicitly closed upstream are closed by server adding closing point rather than discarded; original issuing authority is each FIR
  meteorological authority in the report, AWC is only the aggregator). **Aviation page “Weather” subtab** and Analysis panel “Global aviation weather (observed)” are two entries of the same component
  (no repeated section title inside panel), both giving category distribution, no-category count, hazard-area type distribution, and IFR/LIFR
  airport list (clickable to locate; supports filtering by reporting station code or category, and **also gives both visibility and ceiling** — flight category is triggered by either, when only visibility is shown “IFR with 15 mi visibility” looks like a bug, in measured 241 stations 159 were actually ceiling-triggered), and each has two “Show on map…” toggles, readings and layer toggles are independent;
  **when SIGMET fetch fails count shows as “—” and states it is not 0**, not shown as “no hazard areas currently”
- **European official traffic volume** (EUROCONTROL AIU, public CSV, no key): Aviation page “Traffic” tab gives **daily** flight volume (departures/arrivals/total) for about 377
  European airports, selectable year (from 2016) and date closed interval, including daily trend mini chart and
  airport ranking. **IFR caliber is only provided for some airports** (95/377 in 2026), and IFR and total **are not the same measurement caliber,
  not a subset relationship** (13.9% of rows measured had IFR greater than total) — UI shows the two caliber notes as-is,
  **does not calculate ratio/difference**. Updated per EUROCONTROL release cycle, not real-time; can be downloaded by year in “Local Data” panel to speed up
- Airport arrival/departure flight lists (OpenSky OAuth2, requires free registered client_credentials)
- Military aircraft layer, airport and airspace layers, **aviation navaid layer** (VOR/DME/NDB/TACAN and other ~11k ground navaids and beacons worldwide, distinguished by type with FAA standard symbols — VOR hexagon/DME square/TACAN gear/NDB dot, zoom-graded display, click to see frequency/DME channel/magnetic variation/power), **aviation waypoint layer** (about 32k US route waypoints, FAA CIFP public domain, triangle symbol, must first download in “Local Data”), airway network and routes
- Server-side track recording (track recorder), supports trajectory viewing
- ATC air traffic control section: LiveATC real-time audio channels (concurrent probing of airport mounts) + VATSIM online controller positions (callsign/frequency/ATIS text, searchable, clickable to listen)

**Maritime**
- Vessel AIS real-time positions (AISStream, key required)
- Ports, chokepoints, shipping routes, seamarks
- **UN/LOCODE global trade location code search** (UNECE, no key): about 116k entries, including ports/airports/road-rail terminals/
  inland hubs/border crossings/post offices/pipelines (8-bit function code), coordinates and IATA code, searchable by code/name/IATA and filterable by function
  and country, entries with coordinates can be located with one click. **About 80% of entries have coordinates, airport class only about one third have coordinates**,
  UI honestly marks “no coordinates” and does not provide locate (does not guess coordinates); this table is about 13 MB, can be downloaded in “Local Data” panel

**Transport real-time**
- Global port vessels in port and disruption events (PortWatch/IMF), chokepoint daily traffic
- Netherlands nationwide train/metro/tram/bus real-time positions (OVapi GTFS-RT, built-in minimal protobuf decoder)
- Finland railway real-time train positions + road TMS traffic sensors (Digitraffic/Fintraffic)
- Global bike-share networks and station real-time available docks (CityBikes)
- **Road congestion flow** (TomTom vector tiles, key required): colored by segment congestion ratio, red→yellow→green
- **Traffic incidents/construction/closures** (TomTom, key required, analysis panel viewport search): incident type and delay level labeled in Chinese/English labels,
  when key not configured clearly prompts “Not configured” rather than silently showing “no incidents in this area”
- **Traffic signal locations** (OSM `highway=traffic_signals`, no key, shown at z14+): marks location only,
  UI explicitly states not real-time phase status — globally there is no public source providing real-time traffic signal timing data
- **Global transit/metro network** (Transitland aggregated GTFS, key required, analysis panel search): searches nearby
  feeds by viewport → after selection loads that city’s static network (colored by GTFS route type) and stops, if feed publishes real-time data
  also overlays real-time vehicle positions (60 s refresh); coverage depends on whether local area publishes GTFS open data,
  not guaranteed queryable for any city; each route shows only one representative shape, not distinguishing route variants one by one
- **3D road network**: based on deck.gl `MapboxOverlay` interleaved with MapLibre native layers,
  converts bridge/tunnel height by OSM road tags, presenting truly undulating 3D roads; at zoom ≥16 can toggle **lane lines**
  in layer settings (dashed separators and two-way centerline by equal split of OSM `lanes` total width, estimated by road class when tag missing, illustrative not measured markings) and
  **crosswalks** (OSM `highway=crossing` nodes/`footway=crossing` lines, only shows marked crossings). Road network layers do not participate in depth test,
  drawn in height order low to high, avoiding flicker from depth buffer conflict with basemap at tilted view; Overpass requests have built-in three-mirror fault tolerance
- **Vessel encounter warning**: computes closest point of approach (CPA/TCPA) based on real-time AIS heading/speed, alerts at proximity thresholds
- Analysis panel “Transport real-time” stats: port traffic ranking (clickable to locate), transit operator distribution, train speed distribution
**Weather and ocean**
- Weather overlay tiles (cloud/precipitation/temperature/pressure, OpenWeatherMap)
- Wind particle animation, ocean current particle animation, wave particle animation: all three share one particle engine — fixed 1/60 s step (flow speed, tail length no longer change with monitor refresh rate),
  single-page single rAF scheduling (full frame when map moving, drops to ~30 Hz when static), adaptive particle count by per-frame cost; color/line width/opacity vary with flow speed, color scale is fixed physical range (wind 0–90 km/h,
  ocean current 0–2 m/s, wave height 0–5 m), legend and particles use same set. **Ocean currents/waves do not run onto land** (`/weather/land-mask`, 0.25° land bitmap rasterized from Natural Earth country surfaces,
  land ratio 34.5% vs real ~29%, coastal pixels counted as land, conservative). Flow grid is still backend fixed 12×12 points, so “fine enough” (benchmarked against windy / earth.nullschool) requires switching to GFS/HYCOM data source + WebGL particles, not done yet
- Weather alerts, meteogram, heatmap
- **Geostationary satellite cloud imagery** (layer “Geostationary satellite cloud imagery”): GOES-East / GOES-West / Himawari-9 true color (GOES), visible, clean infrared,
  air mass composite products, last 1/3/6 hours one frame every 10 minutes, playable/pause/step/speed, frames not loaded wait during playback instead of jumping blank; when paused only loads current frame and one before/after (preloads all only on play, fewer requests, saves bandwidth and memory);
  data from NASA GIBS (Web Mercator WMTS, no key, ~1 hour delay relative to capture, not real-time; GIBS has no Sandwich, water vapor, Meteosat)
- **Real-time lightning** (layer “Lightning (real-time)”, Blitzortung volunteer detection network): colored by 1/5/15/30/60 minutes since now, latest batch with glow;
  “Climate → Lightning” subtab gives hourly frequency, recent 1/5 min rate, 1° hotspot cells (click to fly), rough regional share, in-viewport count and location quality;
  “Aviation → Weather” lists airports with lightning nearby (within 8 km “over airport”, 8–25 km “nearby”), with NOAA space weather R/S/G cards.
  Count is relative activity, not absolute lightning count; stats cover only after backend starts receiving
- **Space weather Earth effects**: layers “Shortwave absorption (D-RAP)” (by X-ray flux and solar zenith angle, red circles mark HF receivers inside absorption zone) and
  “Auroral boundary (by Kp)” (can look back at historical geomagnetic storms, adds polar cap absorption zone during SEP), can jump here from Solar System workspace events with one click (see Solar System exploration)
- Sea ice extent (NASA GIBS), tide stations and real-time tide levels (NOAA CO-OPS), cyclone/typhoon tracks (ArcGIS Active Hurricanes primary, GDACS fallback);
  **Tropical cyclone detail panel**: basin and number, first observed/duration, central pressure, 24-hour intensity change (≥55 km/h marked “rapid intensification”),
  movement direction and speed (computed from last two observation points, not official value), observed/forecast peak, stepwise forecast track table, cumulative track length; upstream does not declare issuing agency
  and wind averaging period, missing fields honestly shown as “not provided upstream”
- **Right sidebar location detail** (click any point on map): weather increments (dew point/UV/visibility/CAPE/sunrise-sunset etc.),
  rivers and floods (GloFAS discharge sequence + rising-water hint), layered geology column (Macrostrat, stacked by geological age),
  light pollution level (Black Marble estimate) and astronomical info (moon phase/twilight/observing index)
- **48-hour meteogram**: temperature/feels-like, precipitation amount and precipitation probability (each with independent scale, not sharing one height),
  wind speed/gust/direction, humidity, cloud cover, pressure six subcharts share one hover crosshair, reading all values of that hour at once;
  hour axis taken from Open-Meteo `timezone=auto` returned true local time at that lat/lon, no longer mislabeling UTC hour as local time
- **Historical weather reference**: same day year-over-year comparison at same location (high/low temp/precip/humidity/wind), default this year + recent 15-year
  baseline mean band, can freely add earlier years for overlay comparison, annotates “where today ranks among N years / percentile / deviation from baseline”;
  data source Open-Meteo Archive API (history) + Forecast API (current year observed continued by 16-day forecast, forecast start marked on chart)
- **Model sounding forecast (Skew-T log-P)**: surface + 19 standard pressure levels (1000→30 hPa) temperature/dew point profile curves +
  dry adiabat grid (Poisson equation solved directly, auto-narrows spacing by visible range to avoid crowding at top) + dry adiabat reference line lifted from surface
  (highlighted) + wind barbs per level (short=5kt long=10kt pennant=50kt), hovering any height reads out simultaneously
  pressure/altitude/temperature/dew point/wind speed/direction (linear interpolation between adjacent two levels, reading exactly corresponds to curve segment); data source
  Open-Meteo Forecast API `current` (surface observed) + `hourly` per-pressure-level fields; does not draw moist adiabats,
  does not compute LCL/CCL/CAPE and other derived parameters (needs full parcel lift trajectory and environment curve intersection, wrong calculation worse than none,
  left for later version)
- “48-hour meteogram” “Model sounding forecast” “Historical weather reference” all support **floating window enlarge** (draggable/resizable,
  Esc or click to close; chart truly fills vertically with floating window stretch rather than leaving blank), floating window labels sampling location/lat-lon/data time
- **“Climate” sidebar panel** (formerly “Weather” tab):
  - Overview: greenhouse gases (CO₂/CH₄/N₂O), global temperature anomaly, ERA5 global daily mean temperature, OISST sea surface temperature,
    Arctic sea ice, ocean heat content, global carbon emissions total 9 metric cards (with mini trend lines and change vs 10 years ago),
    sea level rise marked “not available” due to no reliable public data source rather than fabricating value
  - Trends: year-over-year same-day overlay chart (default this year + historical baseline mean band, can check any year to compare),
    country emission ranking (total/per capita switch)
  - Atmosphere: 40-city PM2.5/US AQI ranking, can be shown on map as bubble layer (`osint-airquality`),
    also has satellite/weather layer quick toggles
  - Typhoons: active typhoon list + **historical typhoon search** (NOAA IBTrACS 1980 to present about 4800 storms,
    searchable by name/year/basin/intensity, selected shows full track on map colored by intensity segments)
- **“Local Data” sidebar tab**: lists downloadable datasets by group — **Typhoons** (historical typhoon library and other large datasets),
  **Climate** (each indicator series), **Biology** (**GBIF Backbone simplified taxonomy tree** (about 466 MB gzip tab-delimited text,
  GBIF integrated taxonomic viewpoints, not official catalogs of each country; **extension .txt.gz easily misread as CSV**), **IUCN Red List species list**
  (GBIF-hosted Darwin Core Archive, about 20 MB; contains taxon/distribution/vernacularname,
  **is a checklist snapshot not IUCN official spatial distribution bulk package**)), **Space** (**global historical launch archive 1957 to present**,
  mcval.org/Zenodo CC BY 4.0, about 1.8 MB CSV, 7,651 launches / 51 launch sites; panel has built-in factory snapshot,
  after downloading/updating here server hot-switches to local copy by file mtime, delete auto-falls back to built-in; upstream provides ETag/
  Last-Modified, “Check updates” can judge whether there are new launches; command-line equivalent see `app/scripts/update_launch_archive.py`),
  **Base data** (national borders/first-level admin, global airspace, country metadata, time zone boundaries,
  OSM regional extracts, **UN/LOCODE code table**, **AWC global weather station reference table**, **EUROCONTROL yearly airport traffic**,
  **OWID global energy dataset**, **WRI global power plant database**, **UCDP armed conflict event database**, **UNDP HDI series**,
  **US route waypoints (FAA CIFP, about 32k waypoints, parsed to GeoJSON after download from ARINC 424; US public domain, US coverage only, AIRAC cycle update, download URL is currently known latest cycle)**
  these data repeatedly fetched from upstream by panels, after download server preferentially reads local copy, saving re-download after backend restart or cache expiry), **Regional data** (generated per selection, see below), **Online basemaps** (MapTiler basemaps requiring keys,
  only shows key config status and entry, **no download provided** — tiles fetched block by block on demand, no whole download exists).
  Each shows size/record count/generation time and update check (compare upstream ETag; when upstream version unavailable returns null and
  states reason, **never shown as “up to date”**), supports delete
- **Download by region** (“Local Data” panel top): use **place search** (Nominatim, auto-takes bbox of place) or
  **map box selection** (rectangle/polygon, reusing “Regional data export” selection) to determine range, fetch that area’s
  **administrative boundaries / road network** (Overpass, GeoJSON) or **elevation grid** (Open-Meteo, ESRI ASCII Grid,
  polygon selection cropped by shape, outside shape written NODATA) to local, managed uniformly in “Regional data” group.
  Selection span limit 3° (consistent with Overpass / elevation API), blocked directly when exceeded with reason
  **Road network graded chunking by selection size**: ≤0.3° fetch all roads, ≤1° fetch motor roads (drop footways/paths/service roads), larger only main roads;
  each chunk auto-splits into four by Overpass 8 MB response limit, retries on failure, deduplicates across chunks by way id, downgrade/chunk failure/total truncation all written into dataset’s
  “Note” prompt, not pretending complete (previously one query, city-level selection always reported “response too large”, and by default kept only first 8000 items)
- **Local base data served as-is**: when national borders/first-level admin/airspace have local copy, API directly returns file bytes with ETag/Cache-Control (304),
  no longer parsing and encoding from disk every time (national borders ~400 ms → ~4 ms); corrupted file auto-falls back to upstream; time zone boundaries cached by “file version + current hour”
- Top-bar scene presets added “Climate” “Surveillance” two items, “Weather” “Maritime” “Disaster” “Energy” presets supplemented with new layers;
  legend added missing legend items for surveillance imagery, FIRMS fire points, waves, ocean currents, transmission voltage, power plant fuel, real-time power, etc. previously missing

**Energy and infrastructure**
- Power grid: transmission lines, substations, power plants (thermal/wind/solar), oil/gas pipelines (OpenInfraMap tiles)
- 3D buildings (fill-extrusion, OSM/Overpass viewport pull)
- Railways, water supply, telecom, strategic facilities (subsea cables, data centers, nuclear facilities, offshore platforms, oil/gas)

**Open-source intelligence (OSINT) layers**
- Fire points, earthquakes, volcanoes, air quality, population, land cover (including NDVI and Sentinel-2 10m crop classification)
- GDELT events, conflict zones and front lines, radar, cyber threats, power outages, Telegram sources
- **Surveillance feeds** (independent sidebar panel): multi-country traffic authority static snapshot aggregation (about 14 sources, including Hong Kong/Macau/California/
  Australia NSW/Ontario 511/British Columbia DriveBC/Calgary etc.) +
  manually verified live cameras (YouTube official iframe embed playback), filterable/searchable/clickable popup view;
  **Windowed viewer** (both map popup and sidebar panel entries, reusing project floating window shell, draggable/resizable;
  image adapts by ratio — `object-fit: contain`, follows when window resized and **does not crop image**,
  small-size sources can also be enlarged to fill available area) supports
  **download** and **historical imagery** — images always fetched back via server proxy (cross-origin direct link with `download` is ignored by browser,
  and most snapshot CDNs do not send CORS headers), proxy also undertakes “archive on view”: every view keeps one frame for that camera,
  history accumulates from this (history list refreshes immediately after fetch returns, just-archived frame immediately visible). History split into two categories and
  **honestly separated in UI**: platform archive (kept when user actually viewed/downloaded) and upstream native history — measured
  among 14 sources **only Singapore LTA** supports time-travel backtracking (can go back ≥1 year), other sources’ original images are overwritten in place by upstream,
  UI clearly states “upstream does not provide history” rather than fabricating timeline. Archive retention policy: 200 frames per camera /
  30 days / global 2 GB, first in first evicted
- OONI network interference measurements (country-level anomaly aggregation, 24h/7d/30d + ASN/trend drill-down)
- OSM community disaster extent (damage:* tags, not official boundary caliber), search hit on disaster tag auto-expands extent layer
- **Mapillary street-level coverage** (key required, checked in layer panel): crowdsourced street imagery, vector tiles layered in three levels by aggregation points/
  capture sequences/single images (z0-6/z6+/z14+, imitating Google Earth low-zoom merge display, subdivided into individual points when zoomed in,
  can turn off this subdivision in “Appearance” settings to show precise points only throughout);
  clicking a coverage point opens a floating viewer — freely draggable position/drag corner to resize, can also one-click switch to in-app
  fullscreen; turning in viewer syncs direction cone indicator + current position highlight dot on map, bottom-right can
  optionally show current position mini-map, supports one-click download of current street image; can expand image details (photographer/capture
  time/resolution), and list historical capture dates at same location for switching (restored by coordinate proximity + same-batch aggregation,
  not official direct API); CC BY-SA 4.0, viewer retains official attribution control
- **3D buildings and models** (three no-key sources, checked in layer panel, deck.gl overlaid on MapLibre same
  WebGL context):
  - **PLATEAU Japan 3D buildings** (Ministry of Land, Infrastructure, Transport and Tourism Project PLATEAU): 3D Tiles, covering 45 prefectures
    /306 municipalities; loads official nationwide aggregated dataset by default (LOD1 textured · latest year), deck.gl downloads only tiles in view by
    frustum culling. **Japan only**, LOD1 is untextured massing not photorealistic
  - **OSM2World 3D tiles**: glTF 3D tiles generated from OSM data. **Coverage only Central Europe**
    (measured ~5.6–16.9°E, 45.1–55.8°N), not global
  - **3DMR 3D models** (3dmr.eu, OSM community crowdsourced model library operated by FOSSGIS): searches model
    points by viewport, **downloads that model only when clicking a point** (single glb measured up to 10MB, so no batch preload),
    clear progress prompt during loading, and shows photographer/date/license and other metadata
- **Disaster imagery comparison** (analysis panel): Sentinel-2 per-scene catalog search (by real acquisition time and cloud cover, not annual
  cloudless composite or historical release batch), can select pre-disaster/post-disaster scenes separately for comparison on map
- **CBERS-4A/WPM per-scene catalog** (analysis panel): China-Brazil Earth Resources Satellite, INPE Brazil Data Cube STAC,
  2m resolution, covers South America (not global), no key; this collection has no cloud estimate, honestly shown as “—”
- **Vantor Open Data disaster event imagery** (analysis panel): formerly Maxar Open Data (renamed 2025), curated
  disaster event catalog (not arbitrary range search), 0.3~0.8m resolution, CC BY-NC 4.0 non-commercial license; first lists known disaster events intersecting
  current viewport, after selection drills down to show footprints and official STAC links of each acquisition of that event
  (no pixel-level preview, this project has not integrated COG tile rendering service)
- **Viewshed analysis**: visible range from any point to surrounding terrain (ray-scan terrain occlusion)
- **Urban thermal environment analysis** (analysis panel): pick center and radius (5–25 km), combine same-day forecast or any historical date’s
  real weather (Open-Meteo), overlay 10 m land use, OSM roads/industry/rivers/coastlines, sea temperature, DEM terrain,
  estimate intra-urban 24-hour temperature distribution and thermal circulation (temperature gradient wind, sea/lake-land breeze, slope wind, convergent updraft).
  Hourly animation + wind vectors on map, floating dashboard includes 24 h temperature curve, land use × hour matrix, circulation curve,
  per-cell factor contribution breakdown, profile line; greening rate/albedo/anthropogenic heat/wind speed/water/sea temperature six what-if scenario sliders recompute instantly.
  **This is a diagnostic downscaling estimate of “real weather forcing + underlying surface factors”, not measured surface temperature** (regional mean equals
  Open-Meteo real value, model coefficients are empirical values, not calibrated); population has no raster data source, estimated by built-up area ratio.
  Analysis range can be “center point + radius”, or **manually box-select rectangle or polygon on map** (cells outside polygon do not participate in any statistics);
  persistent status bar on map, can open dashboard or exit analysis at any time
- Global geological map (Macrostrat bedrock units, standard geological coloring), night lights/light pollution (Black Marble),
  celestial subpoints (Sun/Moon nadir position, local ephemeris real-time)

**Economy / Finance** (independent “Economy” panel)
- US Treasury: total federal debt and average interest rates by maturity (no key)
- World Bank: cross-country comparison of major economies GDP / inflation / unemployment / military spending share etc. (no key)
- UN Comtrade: on-demand query of strategic goods (oil/steel/grain/weapons etc. 11 categories) trade flows (no key)
- FRED: 22 US macro indicators, grouped by rates/inflation/employment/growth/money/risk (free key required)
- EIA: WTI / Brent crude and Henry Hub natural gas prices (free key required)

**Energy** (independent “Energy” panel, four pillars; distinguished from “Economy” macro price caliber — this is operations and structure data)
- **Power operations**: US EIA selected 40 balancing authorities (BA), hourly real-time load + generation mix by fuel, click list row
  or map label to expand (free key required, shares `EIA_API_KEY` with economy panel); UK Carbon Intensity API
  national caliber real-time carbon intensity + generation fuel mix (no key); rest of world: Electricity Maps free tier only provides
  about 350 grid zone directory (**no real-time values**), displayed as searchable directory, not labeled on map, no fabricated values
- **Oil, gas and fuel**: EIA US natural gas storage (weekly, BCF, Lower 48 working gas), crude oil production (monthly), coal production
  (annual, short tons, US Total), each with mini trend; **US crude oil import source country ranking** only counts
  `originType=CTY` country-level rows in upstream table — that table also mixes World / OPEC / Non-OPEC / "Canada (Region)"
  aggregate levels, including them causes double counting, share sum exceeds 100%; crude oil and natural gas prices reuse same interface as economy panel,
  not reimplemented
- **Global energy structure (annual)**: EIA International Energy Statistics (each country’s primary energy production/consumption + five-type composition, unit unified as
  quadrillion Btu); OWID global energy dataset (1900–2024 country energy and power structure: renewable share, per capita,
  energy intensity per GDP, power carbon intensity; **aggregate entities like World / Europe / High-income excluded by ISO3 code**);
  World Bank three energy indicators (renewable electricity share, energy use per capita, renewable share of final energy consumption).
  **Calibers must be stated separately**: five-type composition is quadrillion Btu, primary energy total is MTOE, while upstream also
  returns TJ variant for same series, **the three are not convertible to each other** — this project only takes MTOE, otherwise China 2024 consumption would be shown as
  180 million instead of 4298
- **Renewable resources (point assessment)**: NASA POWER (solar irradiance, 10/50 m wind speed, wind direction, temperature at any point) and
  Global Solar Atlas (PVOUT kWh/kWp, GHI/DNI/DIF, optimal tilt). Both **are model/reanalysis estimated values,
  not field measurements**, and NASA POWER is **2001–2020 20-year climatology** — UI labels method and data period as-is;
  two sources fetched separately, one failure does not affect the other, **failure not rendered as 0**
**Cyber intelligence (RECON, “Intelligence” panel)** — all passive queries, no key, geolocatable results can be plotted on map with one click
- DNS resolution (DoH, A/AAAA/MX/NS/TXT/CNAME/SOA)
- IP intelligence (geography/ASN/operator, city-level estimate caliber)
- WHOIS / RDAP (domain and IP registration info, registration country can be located at country level)
- SSL/TLS certificate chain check (validity/SAN/self-signed and hostname mismatch warnings)
- CVE vulnerability search (NVD API 2.0)
- Crypto wallet tracking (BTC / ETH balance and recent transactions) + OFAC sanctioned address auto-comparison
- Sanctions list search panel (OpenSanctions OFAC SDN, by name/alias)
- **Cyber threat situation (OSINT)**: CISA Known Exploited Vulnerabilities (KEV) — official catalog of vulnerabilities “confirmed exploited in actual attacks” (overview stats: total/ransomware-related/forensics-classified/added in recent N days, entries with remediation due date, ransomware association and forensics badges; **KEV is not all vulnerabilities**); latest CVE (NVD by publish date window); botnet C2 entries (reuses abuse.ch Feodo Tracker layer, **C2 server coordinates are hosting location not attacker location**)

**Military activity around the Taiwan Strait** (layer “Military activity around the Taiwan Strait”, off by default)
- PLA aircraft/vessel activity areas and balloon tracks in daily briefing sketch maps of Taiwan Ministry of National Defense (from 2024-09), overlaid with Air Defense Identification Zone,
  median line; supports single day / interval (last 7/30/90 days) view, interval totals sorties, sorties entering ADIZ, median line crossings,
  PLA vessel and official ship counts, click activity area to view day’s numbers and MND briefing original text
- Data proxied by backend from [Median Monitor](https://medianmonitor.com/) public static files (which auto-georeferences/vectorizes MND sketch maps),
  6-hour cache, falls back to old data and labels when upstream unreachable. **Graphics are sketch maps, not measured tracks (position uncertainty ~60 km), may have recognition
  errors**; source data under Taiwan’s “Open Government Data License, version 1.0” (compatible with CC BY 4.0),
  attribution is a license prerequisite, layer panel/popup/legend all labeled, cite MND not Median Monitor

**Humanitarian and conflict events**
- ACLED armed conflict events (battles/explosions/violence against civilians/protests/riots, colored by type, scaled by fatalities)
- ReliefWeb (UN OCHA) disaster and humanitarian crisis bulletins
- WHO disease outbreak bulletins (no key; raw data has no geographic field, parsed to country centroid by title country name)
- **“Activity” panel (change delta engine)**: the above three sources compared round by round, only presents
  added / upgraded (e.g. fatalities increased, disaster status turned to alert) / downgraded / disappeared relative to previous round, not full-refresh list;
  filter by source, click to locate, first round only establishes baseline and produces no records

**Space and research**
- Satellite orbits (satellite.js propagation), 3D satellites, launch sites, auroral oval
- Space launch events (recent/upcoming, launch vehicle and mission info)
- Space panel “Historical Archive” section: **7,651 orbital launches / 51 launch sites from 1957-10-04 to present**
  local static snapshot (mcval.org / Zenodo, CC BY 4.0; LL2 + CelesTrak SATCAT +
  Jonathan McDowell GCAT + Wikidata integrated), complementary to LL2 real-time recent launch feed,
  not constrained by its 15/hour rate limit. Supports search and pagination by launch site (Chinese name + count), era, outcome,
  mission/rocket/operator/COSPAR keyword, shows hit count, success rate, year span and other stats;
  expand detail includes UTC launch time, rocket, operator, pad, mission type, orbit, COSPAR ID,
  cataloged payload count, outcome and **Wikipedia lead image** (prefetched URL to local at build time via MediaWiki batch API,
  mission/payload → rocket model → launch site three-level fallback, zero Wikipedia requests at runtime), and provides map locate,
  view only this site’s launches, mission wiki, launch imagery and “YYYY in spaceflight” annual chronicle links;
  “All historical launches at this site” button in launch site card detail can cross-tab link preset filters.
  Data is low-frequency manually updated: `python -m app.scripts.update_launch_archive`,
  then rerun `python -m app.scripts.build_launch_media` to supplement image index for new entries
- **Space launch statistics and analysis workbench** (`/space/launch-archive/stats` + floating window): based on same archive
  one-time aggregation of yearly multi-dimensional series from 1957 to present (all/success/failure/partial failure, operator country/
  launch-site country/agency, mission type, target orbit, government vs commercial, crewed/lunar/Mars/
  planetary and deep space topics), five subtabs in floating window (overview trend/countries and organizations/missions and orbits/success rate/
  crewed · deep space). Charts fully reuse project standard components (MacroTrendChart/BarRanking/ChartFrame,
  hand-written SVG + `--ut-*` color tokens, zero third-party chart libraries), supports: multi-series overlay comparison (up to 5),
  **multi-data-source access into same curve/table** (archive snapshot, same archive’s “launch-site country” comparison caliber,
  optional LL2 real-time recent feed, launch site index; sources with inconsistent units refused into chart with reason),
  “common base period = 100” normalization, raw polyline/smooth curve (Catmull-Rom, still passing through each data point) switch,
  **“exclude mega constellations” caliber toggle** (Starlink 427 / OneWeb/Kuiper/Qianfan/Guowang etc. total 448,
  about 1/3 of total launches in recent three years, recalculated after exclusion, two calibers cached separately, footnote discloses caliber),
  chart↔data table switch, era/year range, long-table CSV export (curve and table same aligned result);
  row height for equal-height card layout determined only by floating window size (prevents “measure→inflate” positive feedback), adaptive with window/floating window
  resize. Topics are derived calibers of mission type + target orbit + mission name keywords, overlap allowed between topics,
  not equal to official classification (caliber see `app/services/launch_stats.py`)
- Space panel “Launch sites / recovery sites” section: world 13 major space launch site cards (Wikipedia article lead image as faded
  background card face, bottom-right real vector Logos from CNSA/Roscosmos/NASA/SpaceX/ESA/JAXA/Rocket Lab on
  Commons, site country flag reuses macro panel local flag source); click to expand site intro,
  local time (Intl timezone clock) and current weather (Open-Meteo, same chain as top city weather),
  future/historical launch plans at this site (LL2 same 30-min cache filtered in memory by location id,
  no extra upstream request), map locate and Chinese/English wiki links; below divider are 7 major **recovery/
  landing sites** cards (card face only marks country, no agency Logo) — LZ-1/LZ-2, Starbase (chopstick catch),
  Shuttle Landing Facility, Corn Ranch, Dongfeng/Siziwang Banner landing sites, Kazakhstan steppe recovery zone,
  detail includes intro, operating agency, recovery record and locate/wiki links; card images and Logos from
  Wikipedia/Wikimedia Commons (browser direct mainly, backend proxy fallback, for identification use only)
- Space panel “Agencies” section: global 14 major space agencies and companies (NASA/JPL/SpaceX/Blue Origin/
  ULA/Rocket Lab/CNSA/CASC/LandSpace/i-Space/Roscosmos/ESA/JAXA/ISRO) cards,
  same card design as launch site section (curated Commons real photo single-side faded background + real agency
  Logo + flag; ULA/CASC/LandSpace/i-Space auto-hide when no compliant Logo on Commons);
  click to expand agency intro, HQ local time/weather, future and historical launches undertaken (filtered in memory by LL2 provider),
  locate HQ and affiliated launch sites, Chinese/English wiki links
- Space panel “Research” section: global 30 ground astronomical research facilities (radio arrays/single-dish radio/deep space network
  tracking stations/optical observatories, **list and coordinates taken from semi-static layer preset table**, same source as map “Radio telescopes/
  Observatories” layer) + 7 on-orbit space telescopes (Hubble/Webb/Chandra/Gaia/TESS/Euclid/
  Roman); same single-side faded card design, bottom-right real agency Logos (ESO/Caltech/NAOJ/IAC/
  MPIfR/ASTRON/NOIRLab/NSF/JPL/NASA/ESA, auto-hidden when no compliant Logo on Commons);
  click to expand intro/key parameters/operating agencies, ground facilities include site local time and weather and can locate site,
  on-orbit telescopes have no ground position so no locate, detail provides “Launch site detail” button to jump to launch site card detail of the site that launched it
- **Space “Astronomical Observation Workbench”** (floating window): **same top
  entry button + independent floating window as “Sun & Space Weather” “Space Launch Statistics and Analysis”**, hosted by `AstroHost` in Map/Cesium workspace, floating window does not unmount with sidebar tab switch;
  entry button can specify landing directly on a section. Aggregates astronomy/night-sky capabilities previously scattered in project into one place, no new third-party
  data sources added; **observing weather correction** reuses hourly cloud cover and Air Quality dust already requested by `/weather/forecast`
  (`utc_offset_seconds` lets frontend precisely align location local hour with browser-local ephemeris dark window), zero config zero new upstream.
  Four sections: ① **Today’s sky events** — MET Norway Sunrise 3.0 official Sun/Moon event table (sunrise/sunset/
  solar transit and midnight/moonrise/moonset/lunar transit and lower transit time, azimuth, altitude, visibility, JPL DE405
  ephemeris moon phase angle), local twilight table (civil/nautical/astronomical), light pollution level and Bortle estimate,
  observing index (includes tonight dark-window night mean cloud weather factor) and tonight astronomical dark window, dust transparency reference;
  ② **Planetary phenomena** — `/space/astro/planets` uses **local JPL DE440 ephemeris (skyfield offline calculation,
  zero network no key, NASA/JPL official precision, public domain)** to give Mercury~Pluto + Sun/Moon apparent RA/Dec
  (of-date), horizon altitude/azimuth, phase angle/illuminated fraction, Müller approximation apparent magnitude, Earth distance and subpoint;
  KPIs (currently visible/highest/brightest) + table sorted by altitude + click row to fly to subpoint + CSV export;
  ephemeris file (119MB, public domain) registered in “Local Data” page “Space” group as
  **“JPL DE440 planetary ephemeris (1849–2150)”**, supports download/check update/delete (downloaded from JPL NAIF,
  static archive basically won’t update; takes effect immediately after download without restart, ephemeris handle auto-released before delete); when missing
  section gracefully degrades to placeholder prompt; this local ephemeris lacks Mars~Pluto barycenter segments, auto-falls back to system barycenter
  caliber and marks “barycentric” in table (no impact for star-finding/observation); ③ **Time-series stats** — next 7/14/30 days daily sunrise/sunset, day length,
  astronomical dusk end/dawn start, dark window duration, night mean cloud (Open-Meteo hourly mean within dark window, only covers nights within 168 hours), moonlight and moon phase timetable
  (locally computed), with moonlight curve, average/longest dark window, **good observing nights** (has dark window ∩ moonlight ≤25% ∩
  cloud ≤30%, whole row highlighted in daily table) and new-moon window stats, long-table CSV export (table and CSV same source, missing exported as empty not zero-filled);
  ④ **Site light pollution** — `/space/astro/light-pollution/sites` concurrently samples 33 ground observatory/
  radio and deep space network sites (list same source as map “Radio telescopes/Observatories” layer, space panel “Research” section),
  sorted by brightness, stats by level distribution, filter by type, click to locate site and export CSV; single site failure independently
  marked `available=false`, never filled as 0. Tables/KPIs/charts/CSV all reuse project workbench standard
  (`.la-events` sticky header and tabular-nums, `--ut-*` colors, MacroTrendChart hand-written SVG,
  downloadCsv), zero third-party chart libraries
- **Solar System exploration workspace** (NASA Eyes-aligned edition, independent full-screen engine): four entries — sidebar “View mode”, top of Space panel,
  Astro Observation Workbench “Planetary phenomena” toolbar (“View in Solar System”), Earth Cesium top-left (focuses Earth directly on entry),
  mutually exclusive with MapLibre / Earth Cesium as three-way choice. Uses **local DE440** to compute heliocentric ICRF planetary positions and
  real trajectory samples up to selected time (512 points per body, not circular/Kepler approximation), orbital distances keep true proportion, symbols moderately
  enlarged; **JPL Horizons** gives heliocentric vectors for 16 deep-space spacecraft (Voyager 1/2, New Horizons, Pioneer 10/11, Juno,
  Parker Solar Probe, Psyche, Lucy, JUICE, Europa Clipper, OSIRIS-APEX, James Webb Space Telescope, BepiColombo,
  Solar Orbiter, Nancy Grace Roman Space Telescope); during playback switches to locally interpolated Horizons windows prefetched by month and written to disk cache
  (`/spacecraft-positions`, limited to 2 concurrent + negative cache), positions continuous without hammering upstream; JPL **CNEOS CAD**
  lists near-Earth object close approaches within 0.05 AU in next 60 days (including 3σ distance interval, clickable to locate small body).
  - **~100 locatable targets**: besides DE440 planets and Horizons spacecraft, 25 planetary satellites, 9 dwarf planets,
    23 asteroids, 17 comets and interstellar objects carry **JPL SBDB / Horizons orbital elements**
    (offline generated `solar_elements.json` by `backend/scripts/build_solar_elements.py`), frontend does two-body
    Kepler propagation every frame (ellipse and hyperbola), satellites overlaid on parent body’s real-time position, shown and orbit ring drawn only when close to parent system;
    compared with Horizons real vectors, most satellites have angular error < 1° (targets under strong perturbation like Hyperion have larger error), UI uniformly labels
    “element propagation (approximate)”.
  - **Celestial sphere**: HYG star points + IAU 88 constellation lines and Chinese names (d3-celestial, BSD-3) + Milky Way glow band procedurally generated by galactic coordinates
    (illustrative, not survey imagery); celestial sphere radius always larger than camera distance to farthest target, pulling out to 100 AU still won’t
    occlude far-side orbits.
  - **Tools**: top-bar search jumps directly to any locatable target, layer panel (satellites/dwarf planets/asteroids/comets/spacecraft/tracks/names/
    constellations/constellation names/Milky Way 10 items), two-target **distance measurement** (km / AU / one-way light time, updates with simulated time), natural lighting and
    ambient lighting switch, follow and **auto-orbit**, detail card real-time heliocentric distance/geocentric distance/light time. In overview inner planets too close to Sun,
    Moon close to Earth auto-hide names, appear again when zoomed in (selected target always shown).
  - **Spacecraft close-up**: 3D models of locatable spacecraft (`frontend/public/solar/models/`) come from redistributable official sources:
    Voyager, Pioneer, Parker, Webb, OSIRIS-REx (used for OSIRIS-APEX) from **NASA 3D Resources** (NASA states free, no copyright);
    Juno, New Horizons, Psyche, Lucy, JUICE, Europa Clipper, Roman Space Telescope and ISS, Hubble, Earth observation satellites etc. total 40
    from **NASA Eyes on the Solar System** public static assets (produced by JPL, credited Courtesy NASA/JPL-Caltech per JPL image use policy,
    `backend/scripts/fetch_eyes_models.py`). None imply NASA/JPL endorsement.
    ESA SciFleet official models for BepiColombo and Solar Orbiter are constrained by ESA standard license (usually non-commercial only), **not distributed with repository**,
    these two spacecraft show as circle markers; if needed for local personal use, can download from SciFleet and rebuild with `backend/scripts/build_esa_pbr.py` (local Blender).
    All compressed with gltf-transform Draco, textures down to 1024 px. Models placed at true size (meters), near clip plane pushed to ~15 cm, after focusing camera flies directly
    to tens of meters from model, can continue closer to a few meters to inspect details; distant ones replaced by circle markers.
  - **Full mission route and attitude**: when spacecraft selected draws **launch to now** (solid, ephemeris reconstructed) and **planned prediction** (dashed) full route,
    launch point and predicted endpoint labeled (`/spacecraft/{id}/route`, Horizons single request, uniform step, fast-flyby missions take 1–2 day step;
    when encountering “ephemeris only to a certain date” auto-truncates to boundary). Routes drawn with small-value relative-anchor coordinates, do not drift from spacecraft at tens to hundreds of AU.
    Model attitude oriented by mission rules (`solarAttitude.ts`): Voyager / Pioneer / New Horizons antenna dish points to Earth, Parker heat shield toward Sun,
    Webb sunshield toward Sun, Juno / Psyche / Lucy / JUICE / Europa Clipper / Roman solar panels face Sun; 16% fill light on backlit side so no longer pitch black.
    This is mission-attitude-rule visualization, not telemetry attitude; unregistered models keep default orientation.
  - **Full-dome textured planets** (`solarPlanets.ts`): nine major bodies are textured spheres at any zoom (enlarged to at least 3–8 pixels and capped by distance to parent),
    with day/night shading and terminator along Sun direction, Earth night side is NASA Black Marble city lights, atmospheric bodies have limb glow and halo, Saturn rings scaled by same factor.
  - **Real surfaces for moons and dwarf planets**: Io through Callisto, Enceladus through Rhea, Titan, Iapetus, Triton, Pluto, Charon, Ceres total 14
    USGS Astrogeology global mosaics (public domain, `backend/scripts/build_moon_textures.py` downloads and aligns by center longitude in `.lbl`, down to 2048×1024,
    published with frontend at `public/solar/textures/moons/`). Small bodies without real texture (Phobos / Deimos, asteroids, small moons) keep markers only, no longer draw illustrative spheres.
  - **Orbit of selected small body**: densely sampled locally centered on current position and drawn with relative coordinates, when zoomed in body always falls on its own orbit line
    (uniform whole-orbit sampling at tens of AU can have chord error of thousands of km).
  - **Catalog page**: top drawer-style overlay, occupies only ~46% of screen height at top, keeps scene below, fade in/out on open/close;
    left column “Voyager’s Grand Tour” dynamic scene — NASA 3D Resources “Voyager Probe (A)” model offline-extracted full vector wireframe (~15.6k crease edges),
    probe flies into screen depth, stardust streams toward camera, high-gain antenna points opposite travel direction (looking back at Earth); also shows Voyager
    1 and 2 **current distance from Earth** (Horizons ephemeris + DE440 Earth position real-time computed, advanced every frame), AU,
    one-way light time, radial velocity and mission days, one-click locate in scene. Right column title, search and target stats in one row, below five
    columns aligned to NASA Eyes Menu each scrollable, satellites grouped by parent, locatable items carry green dot.
  Time engine is rAF continuous UTC clock (clamped 1950–2050, auto-pauses at boundary), bottom time bar has LIVE/REAL RATE,
  real drag slider and 1 min~30 days/sec forward/reverse speeds; share link `?engine=solar-system&at=&rate=&mode=&target=`
  restores on startup. **Close-up visuals**: when planet/moon selected renders **true-scale textured sphere** at real position (with axial tilt and rotation),
  Saturn adds hand-written ring geometry; satellites/dwarf planets/asteroids draw illustrative material spheres by catalog radius. Real textures placed in
  `backend/data/local/solar/textures/` take effect via `/assets-file` whitelist endpoint (manifest see `/assets`),
  canvas procedural generation when missing. Position display continuously interpolates/extrapolates by **simulated time** between samples (backend ~one sample per 0.9 s,
  deviation smoothed within 0.4 s when new sample arrives), playing timeline no longer “moves then stops”; model, close-up sphere and camera follow read same position function,
  close-up view rotation no longer flickers. Cesium default “double-click entity = track” disabled to avoid fighting with own camera control causing per-frame jitter.
  - **Moon / Mars surface mode**: NASA/JPL Solar System Treks LRO WAC / Viking MDIM WMTS imagery (Mars imagery with
    saturation and contrast correction), constructs ellipsoid by body **true radius**, overlays LOLA / MOLA measured elevation; camera clamped above terrain every frame
    (no longer drills underground), can pull out to ~40x radius to see full orbiter orbits. Overlays and tools:
    - **IAU place names**: Moon 487, Mars 581 major landforms (maria and plains, craters, mountains, canyons, highlands), from USGS Planetary Nomenclature Gazetteer
      (`backend/scripts/build_surface_names.py` offline generated, ~67 common names with Chinese translations); click shows extent circle and detail,
      back-side labels culled by horizon, do not show through sphere.
    - **Landing sites and space missions**: Moon 34, Mars 14 (Tranquility Base/Apollo, Chang'e, Chandrayaan, Spirit/Curiosity/Perseverance/Zhurong etc.),
      classified by crewed, rover, lander, sample return, crash, impact, coordinates compiled from mission published values (precision hundreds of meters to km, some marked “approx”).
    - **Orbiter real-time position**: JPL Horizons subpoints (`/solar-system/orbiters/{body}`, window by orbital period, frontend interpolates every second), 
      Moon LRO / Danuri / Chandrayaan-2 Orbiter, Mars MRO / Odyssey / Mars Express / ExoMars TGO / Hope; draws full inertial orbit circle synced with body rotation.
      Horizons does not include Tianwen-1, Queqiao, Chang'e orbiters.
    - Layer panel (place names / landing sites grouped by class), place name and mission search, **surface two-point distance** (great-circle distance, straight-line distance, bearing, elevation difference), graticule and status bar.
  - **Linkage with Space panel**: Space panel adds “Deep Space Missions” tab (Moon / Mars / deep space probes): landing site stats, orbiter real-time subpoint and altitude,
    probe heliocentric / geocentric distance and light time, next 30 days launches to Moon/Mars; each item can one-click jump into corresponding view and locate,
    workspace detail card can also go back to that tab (`store/solarLinkStore.ts`).
  - **Artificial objects around planets** (in Solar System overview select Earth / Moon / Mars, visible when zoomed in): space stations and major satellites shown as markers + labels,
    **clickable** to open detail card (real-time orbital altitude / speed / period / agency, Moon and Mars orbiters can one-click enter surface mode to view subpoint),
    when parent body or any of its satellites selected draws **one orbit circle** for all satellites of that parent (selected one highlighted). Earth orbit 28 platforms use Celestrak TLE + frontend SGP4
    (precession folded back to ICRF, 0.26 km vs JPL Horizons same-epoch vector): ISS, **China Space Station (Tiangong)**, Hubble, Chandra, NuSTAR, IXPE,
    SDO, Terra / Aqua / Aura, Landsat 8/9, Suomi NPP, NOAA-20, GPM, SWOT, ICESat-2, Sentinel-6, and Europe (XMM-Newton), India (AstroSat),
    **China (DAMPE, HXMT, Fengyun-3D / 4A)**, **Russia (Meteor-M, Elektro-L, Arktika-M)**; navigation constellations and mega constellations not included.
    Moon / Mars orbiters use Horizons inertial position + velocity (cubic Hermite interpolation, `inertial` field in `/orbiters/{body}`).
    Sun-Earth L1 / L2 SOHO, DSCOVR, Wind, ACE, IMAP, Euclid merged into spacecraft list (auto-narrows window when Horizons only computes a few weeks ahead).
    33 NASA Eyes official models (space stations, observatories, Earth observation satellites, orbiters, L1/L2 probes) published with frontend; China, Russia, Europe, India platforms have no
    openly licensed models, keep default markers (detail card honestly notes). `GET /solar-system/earth-satellites` returns curated catalog + latest TLE.
  - **Heliospheric space weather** (layer panel “Space Weather” group, follows timeline, can replay 2010 to present): DONKI coronal mass ejections drawn as spherical-cap cones by best analysis
    direction (HEEQ) and half-angle, advanced to 2 AU with drag model (DBM, Vršnak 2013) over simulated time; draws **Parker spirals** for each planet and spacecraft by then-current measured solar wind speed
    (OMNI / SWPC) and marks footpoint; M/X class flares draw solar surface source direction. Left topic panel four subtabs:
    **Event chain** (flare → CME → shock / SEP, linked by DONKI associations, click to dial timeline), **Arrival forecast** (each target side-by-side DBM, official
    WSA-ENLIL forecast and measured shock arrival and error), **Forecast verification** (window bias / MAE / std / hit rate, compared against CCMC Scoreboard
    baseline), **SEP magnetic connectivity** (footpoint and source longitude difference, same method as Solar-MACH). Each event can “View impact in Earth view”: flare → shortwave absorption,
    CME / shock → auroral boundary by Kp, SEP → polar cap absorption zone; Earth-side banner can “View source in Solar System” to jump back. Design see
    [spec](docs/superpowers/specs/2026-11-21-heliosphere-space-weather-design.md). **Caliber**: DONKI is preliminary research product,
    CME longitude error can reach ±20°; DBM one-dimensional simplification only for comparison; historical X-ray approximated by flare class; by default only draws key CMEs (ENLIL-simulated,
    ≥ 800 km/s or selected).
  - **Earth magnetosphere and radiation belts** (layer “Space Weather → Earth magnetosphere and radiation belts”, zoom in to Earth): driven by measured solar wind (OMNI2 / SWPC density, speed, Bz)
    Shue 1998 magnetopause, Farris & Russell bow shock, inner/outer radiation belts and plasmapause illustrated by dipole field lines (Carpenter & Anderson, max Kp in prior 24 hours),
    changes with timeline; space weather panel “Magnetosphere” subtab gives readings, ±5 day magnetopause / plasmapause curves and periods when “magnetopause compressed inside geostationary orbit”
    (Gannon storm 2024-05-10 18:00 to 05-11 15:00, minimum ~5.1 Re). Earth map “Auroral boundary (by Kp)” layer also draws plasmapause footpoint.
    Empirical / illustrative model, not a particle flux model. Design see [spec](docs/superpowers/specs/2026-11-21-magnetosphere-design.md).
  - **Moon and Mars gravity fields** (Moon / Mars surface → layer “Topics → Gravity field”): synthesized from NASA PDS GRAIL GRGM1200A (first 180 degrees, ~30 km) and
    MRO JGMRO_120F (120 degrees, ~90 km) spherical harmonic coefficients on backend into 1° global free-air gravity anomaly and geoid, divergent colormap overlaid on surface imagery; topic panel gives
    cursor reading, area-weighted stats and strongest positive/negative anomalies (with nearest named feature, click to fly): Mars strongest is Olympus Mons +3174 mGal, Tharsis geoid ~+1.8 km;
    Moon nearside Mare Imbrium, Serenitatis, Crisium and other mascons clearly visible. Mutually exclusive with Mars dust topic. Free-air anomaly includes terrain contribution, not Bouguer anomaly. Design see
    [spec](docs/superpowers/specs/2026-11-21-gravity-field-design.md).
  - **Lagrange points and Hill spheres** (layer "Dynamics → Lagrange points and Hill spheres"): circular restricted three-body model, computed every frame from the instantaneous positions of Sun–eight planets and Earth–Moon:
    L1–L5 (collinear points solved by Newton iteration) and Hill circles; the selected system is highlighted and labeled; the right panel gives mass parameter μ, L1/L2/L3 distances, Hill radius, Routh stability criterion,
    known Trojan counts and zero-velocity curves (Jacobi constant, near-secondary / global modes). For the Sun–Earth system it lists the actual offsets of SOHO, DSCOVR, Wind, ACE, IMAP, Webb and
    Euclid from the theoretical L points (Horizons ephemerides, i.e. the scale of halo-orbit amplitude: SOHO ~260,000 km, Webb ~610,000 km), and computes from the measured solar-wind speed the
    L1 warning lead time (~71 minutes at 349 km/s), sharing the same source as the space weather panel and the map aurora / HF absorption layers. Orbital planes approximated by the ecliptic. Design in
    [spec](docs/superpowers/specs/2026-11-21-lagrange-points-design.md).
  - **Asteroid belt, Kuiper belt, Oort cloud and Halley's Comet** (layer group "Small-body belts", four independently switchable toggles sharing one right-side topic panel):
    - Asteroid belt: ~33,000 real JPL SBDB orbits with H < 14, propagated two-body along the timeline, colored by near-Earth / Hungaria / inner-middle-outer main belt / Hilda / Jupiter Trojans
      (the two Trojan swarms 60° ahead of and behind Jupiter are clearly visible); the panel shows a semi-major-axis histogram of all ~900,000 numbered asteroids, with Kirkwood gaps lining up with Jupiter resonances (4:1, 3:1, 5:2, 7:3, 2:1, 3:2, 1:1).
    - Kuiper belt: all ~8,400 trans-Neptunian objects, colored as plutinos (3:2), 2:1, classical belt, scattered disc and detached objects; the panel gives an a–e plot (q = 30 / 40 AU curves and Neptune resonance lines) and notable objects.
    - Oort cloud: never directly observed, shown schematically over its inferred extent — inner cloud (Hills cloud) as a 2,000–20,000 AU thick disk biased toward the ecliptic, outer cloud as an isotropic shell out to ~100,000 AU,
      plus the Sun's Hill sphere under the galactic tide (≈ 1 pc) and the true direction of Proxima Centauri; only shown once the camera is beyond 150 AU, with a one-click "zoom out to 250,000 AU" in the panel. The panel gives a logarithmic scale bar from 1 AU to Proxima
      (light-travel time, Voyager 1's live distance and how many more years it would take) and the 1/a distribution of long-period comets (the Oort spike; SBDB osculating elements, so the spike is broadened).
      Maximum camera distance raised from 500 AU to 400,000 AU; the near clipping plane scales with the camera's distance from the origin to avoid NaN in frustum calculations at 1e13-scale coordinates.
    - Halley's Comet: always shows the full orbit, current position, a schematic anti-sunward tail, and perihelion / aphelion (passed 2023-12-09); the panel gives heliocentric distance, distance from Earth, days until the 2061-07-28 perihelion,
      retrograde inclination, the two meteor-shower dates (Eta Aquariids, Orionids) computed day by day from this year's Earth orbit, and a table of returns (can jump to the 1986 Giotto flyby); the guided tour adds "Halley's Comet perihelion / aphelion".
    The asteroid and Kuiper belts sit on a density glow made by blurring scattered points at the objects' real positions; point size follows absolute magnitude.
    Workspace performance with these layers on: see [performance tracking OPT-003](docs/performance-optimizations.md) (all layers static ~150+ FPS, 80+ FPS at 1 day/s playback, 1920×1080).
    Design in [spec](docs/superpowers/specs/2026-11-21-small-body-belts-design.md).
  - **Astrodynamics** (toolbar "Astrodynamics", left topic panel):
    **Launch-window porkchop plots** — pick any two planets; departure × arrival date grids (120×120 in ~1 second) are solved from local DE440 ephemerides with a vectorized universal-variable Lambert solver;
    the heat map switches between departure C3 / arrival v∞ / total Δv (departing from a 200 km parking orbit), with contours and time-of-flight lines, minimum-C3 and minimum-Δv windows, and the synodic period;
    clicking a cell draws the transfer orbit in the scene and sets the timeline to the departure date. Real missions (Spirit, Opportunity, Curiosity, MAVEN, InSight, Hope, Tianwen-1,
    Perseverance, Venus Express, New Horizons) are marked by verifiable launch/arrival dates and can jump to the Earth map to see the launch site; the space panel "Deep-space missions → Mars"
    has a direct "View launch window" link. **Gravity assists** — from full Horizons trajectories, computes heliocentric speed, local escape speed and specific orbital energy curves (marking when energy turns positive,
    i.e. the moment of escaping the Solar System), automatically detects each flyby/orbit insertion, fetches finely sampled planet-centered state vectors from Horizons, and solves the two-body hyperbola for periapsis altitude,
    v∞, deflection angle and the velocity change from the gravity assist. Measured: Perseverance-date C3 = 14.46 km²/s²; Voyager 2 closest approach to Jupiter 721,375 km,
    Neptune flyby altitude ~4,600 km; Juno Earth flyby altitude 562 km. **Scope**: Lambert is heliocentric two-body, zero-revolution direct transfer, without escape/capture legs or deep-space maneuvers.
    Design in [spec](docs/superpowers/specs/2026-11-21-astrodynamics-design.md).
  Data note: ephemerides/predictions, not live telemetry; element propagation and procedural textures are approximate/schematic. Phased implementation and QA records in
  [NASA Eyes parity plan](docs/solar-system-eyes-parity-plan-2026-11-11.md) and
  [delivery polish log](docs/solar-system-polish-2026-11-11.md)
- Observatories, polar research stations, radio research stations

**Disaster and event simulation** — a dedicated "Simulation" sidebar panel for consequence modeling of hypothetical events: pick
a point of impact on the map, pull in that point's live/historical weather, terrain elevation and surrounding population/facility distribution, and compute
a mappable impact footprint from published effect models; if any external source is unavailable the core calculation still returns, with only the corresponding enhancement marked as degraded.
Tsunami / wildfire / nuclear fallout support a **draggable time slider** to replay propagation/spread/decay (the backend already
returns results at multiple time points; the slider filters on the frontend, no new request); all nine simulation results support
**full JSON export**
- **Nuclear strike simulation**: fireball / blast overpressure rings / thermal burns / initial nuclear radiation / radioactive fallout plume,
  with a built-in reference library of real warhead yields; burst type is airburst (custom height; automatically degraded to an
  equivalent surface burst when terrain blocks it) / contact surface burst; assesses exposed-population casualties and damage levels for key facilities such as government/military/police/fire
  (adjusted for terrain line-of-sight shielding), and outage status of power/water/telecom infrastructure; footprint labels can be pinned;
  fallout dose rate decays over time per the Way-Wigner law (drag the slider to see any moment),
  while the fallout rings' geographic extent is solved at H+1 and does not deform with the slider (model simplification)
- **Earthquake intensity simulation**: source parameters + surface site conditions (GB/T 17742 intensity scale) to estimate isoseismal rings and
  building vulnerability, with a built-in historical earthquake library (Tangshan / Wenchuan / Great East Japan, etc.)
- **Flood inundation simulation**: static-threshold (bathtub) inundation model on batched elevation grids with connected-region flooding
  (low areas cut off by terrain are excluded), estimating inundated area and affected settlements/facilities
- **Tsunami propagation simulation**: arrival-time rings of shallow-water waves excited by a submarine earthquake, plus coastal run-up / warning-level estimates,
  with a built-in historical tsunami library (2004 Indian Ocean, 2011 Great East Japan, etc.)
- **Wildfire spread simulation**: Alexander / Van Wagner elliptical spread theory, wind-driven multi-time-step fire perimeters
  (ignition point at the ellipse focus), combined with live/historical wind fields and impacts on settlements/facilities along the way
- **Storm impact simulation**: simplified wind-profile model + Saffir-Simpson categories, wind radii (34/50/64 kt),
  storm surge and rainfall estimates; pure calculation with no external dependencies
- **Evacuation simulation**: given an evacuation origin and radius, estimates the population to evacuate and picks the nearest candidate for each of five destination types — civil-defense shelters / squares and
  open ground / railway stations / airports / outbound highways — then routes them over the real road network with OSRM to get
  travel times (accounting for live/historical weather effects on walking/driving speed); **evacuation progress playback** — like a navigation app,
  each route is split into traveled / remaining segments by that candidate's own travel time and highlighted dynamically
- **Evacuation under hazard**: an evacuation simulation can be attached to the result of any of the hazard simulations above, answering under concrete hazard conditions
  "where to go, whether there is time, and which roads to avoid". The danger zone is **taken from the simulation result currently on screen**
  (not recomputed by the backend), so what you see is what is used; each of the six hazard panels offers a one-click "Run evacuation
  for this hazard" once it has a result. It determines: ① whether each destination lies in the danger zone (safe / marginal / unsafe, with the concrete reason,
  e.g. "inside the 5 psi blast ring"); ② whether the route crosses the danger zone (marked **unknown** when no real road geometry is available,
  never passed off as "does not cross"); ③ time window — hazards with a time dimension, such as tsunami arrival rings and multi-step wildfire perimeters,
  give an evacuation window and margin, explicitly marked as an **upper bound** ("reached no later than this moment");
  for instantaneous effects such as blast or shaking intensity it states plainly that "the hazard has already reached the origin; there is no evacuation window"
  (rather than a blanket "too late"); ④ hazard-specific advice (sheltering nearby is usually better than long-distance evacuation under nuclear fallout,
  vertical evacuation first for tsunamis, shelter in place once a storm exceeds thresholds, etc.). The best candidate is now **ranked by safety tier first, then by
  travel time within a tier**; unsafe candidates are always kept and labeled — "every direction is unsafe" is itself an important conclusion
- **Water and power outage simulation**: **draw an analysis area** on the map (or use the current view, span limit 0.5°),
  assume the supply side in the area (power plants / substations / waterworks / wastewater plants / pumping stations / water towers) is down, then find
  demand-side facilities (hospitals / schools / industry / airports / **metro / railways / ports** / charging stations / residential areas), power-line / pipeline /
  **electrified railway** corridors and settlement population, and grade the impact by dependency relationships and backup-duration magnitudes from public emergency-management practice
  (hospital backup generation 24–72 h, airports as first-class loads, **metro traction power loss halting entire lines while tunnel
  ventilation / drainage / signaling lose power at the same time, electrified-railway catenary loss causing widespread cross-line delays, port quay cranes stopping and
  reefer containers losing power**, etc.), summarizing affected population, installed capacity and pipeline / rail length; **installed capacity comes from the
  WRI Global Power Plant Database** (same data path as the energy panel, snapshot basis, merged with OSM power plants with 300 m de-duplication);
  **hazard linkage** — the storm / flood / tsunami / wildfire / earthquake panels offer a one-click "Simulate power and water outage for this hazard",
  switching the supply-side assumption from the "total outage" upper bound to that hazard's damage-ratio range (e.g. typhoon 30–60%, tsunami 60–90%);
  when Overpass or WRI is unavailable it is marked as degraded via meta.sources, so a single source failure never takes the whole simulation down
- **Asteroid impact simulation**: set the impact point and body parameters (diameter / velocity / density with icy / stony / iron presets,
  entry angle, **incoming azimuth**, ocean or not); kinetic energy is converted to TNT equivalent and nuclear-burst scaling laws give blast /
  thermal radiation / fireball, Collins et al. (2005) scaling laws give the final crater and ejecta isopachs, the impact tsunami uses deep-water
  attenuation approximations for amplitude-threshold rings, and impact seismicity gives a moment magnitude; **non-iron bodies under 150 m in diameter are automatically treated as high-altitude
  airbursts** (Tunguska / Chelyabinsk type, no crater or ejecta); built-in historical event library (Chelyabinsk /
  Tunguska / Barringer / Chicxulub); **the entry trajectory rises segment by segment along the incoming azimuth to atmospheric entry (~100 km),
  with the incoming dashed line shown in both 2D and 3D globe modes**; **impact dust plume** uses public aviation volcanic-ash thresholds
  (4/2/0.2 mg/m³) to grade downwind plume concentration, with **airport operating status grades** within the assessed area
  (destroyed / severely damaged and closed / runway inspection / restricted operations, from OSM airport search) and **live airborne aircraft in range**
  (community ADS-B snapshot, each aircraft graded for blast damage and dust-plume zone); **live ship damage assessment in range**
  (in-project AISStream snapshot, assessment radius covering the tsunami threat rings, clamped at 600 km, each ship graded in the order blast damage →
  tsunami amplitude ≥0.5 m threat → dust-plume impact, plotted as orange points); exposed population / casualties (ring-area apportionment
  + OTA casualty-rate tables) and power / water / telecom damage reuse the nuclear strike simulation pipeline; megaton-plus yields are extrapolations beyond the nuclear scaling laws'
  valid range, with radii clamped at 1000 km and labeled honestly; one-click linkage to evacuation and water/power outage
  simulations (impact damage ratio 60–90%); weather / OSM exposure assessment / airport search / ADS-B / AIS are all **requested concurrently
  with per-item time limits (Overpass worst case capped at 100 s)**, so a slow upstream cannot drag the response out to minutes
- All of the above are based on published effect scaling laws / physical models or real road-network routing, for consequence assessment and disaster-preparedness research;
  they contain no weapon-design information and are not official warning products

**Broadcast, TV and shortwave**
- Radio stations (Radio-Browser, multi-mirror failover), Shoutcast
- Internet TV (mainly iptv-org + Free-TV as a supplementary source, de-duplicated across sources, ~11,000 channels / 179 countries)
- Shortwave receivers (KiwiSDR, ~800 online receivers worldwide): frequency quick-reference → pick a station and tune remotely
- Global draggable / resizable / pinnable floating player, HLS (hls.js) playback, favorites, playback timeline
- Map layers for radio stations and shortwave receivers; click a city to see local programming

**System status** (dedicated "Status" sidebar panel)
- Source list: live availability probing of all external data sources (42 items), loaded progressively over SSE item by item,
  avoiding full-screen polling flicker
- Status topology: visual topology of frontend → backend → source categories, expandable to show the dependencies between specific sources and their consumers
  (layers / panels / tools); a shared-resource dependency table marks single points of failure (e.g. MapTiler / Overpass /
  Open-Meteo), which features they affect and how they degrade

**Key management** (dedicated "Keys" sidebar panel)
- Centralized registry for all keyed sources (FIRMS/NVD/FRED/EIA/Bing Maps/Tianditu/Shoutcast/ACLED/
  ReliefWeb/OpenSky (basic auth and OAuth2 registered separately)/AISStream/MapTiler/OpenWeatherMap/
  TomTom (traffic tiles + incident search)/Transitland (global bus/metro)/Mapillary (street imagery,
  actually connected directly by frontend at runtime, only centralized test/view here) total 17 items): fill status,
  health check (one-click test whether it can be called normally)
- Supports manually filling/changing keys directly in the UI (no restart, no `.env` change), plaintext not echoed back after save
- Multiple keys can be configured for the same source, auto-rotates to the next on quota exhaustion/request failure (401/403/429),
  with manual rotation or clear

**Appearance and personalization**
- Three UI styles: Classic (original look) / Tactical Terminal (cool neutral tone, Chinese minimum 11px, enabled layer rows fully highlighted, top bar layer group shows “all on / partially on” ratio) /
  HUD Overlay (map fills screen; top bar, sidebar, details and status bar float as translucent rounded panels; on Firefox sidebar background blur is disabled to avoid flicker over WebGL). Can be freely combined with light / dark theme, accent color, font; design drafts and review notes in `docs/ui-audit/`.
  In new styles, layer tabs are split into “Data Layers / Basemap & View” sub-tabs (data layers top shows current basemap summary), clicking a top bar layer group shows per-layer switch status in the group,
  and provides “Complete this group / Keep only this group / Turn off this group” (undoable); context menu is split into “Query / Annotate / External” groups with in-menu shortcuts (W weather, I details, P pin, etc.),
  left panel defaults to 420px, navigation bar grouped by purpose; Classic style keeps original layout, original menu and “Overlay / Replace” dialog
- Appearance menu: light / dark / follow system theme, accent color (in-page color picker; custom color auto-lightened / darkened when contrast on background is insufficient, saved value is still the original color),
  font (default / system / monospace / serif, buttons show actual font preview; Chinese uniformly uses locally bundled Noto Sans SC / Noto Serif SC variable fonts),
  page zoom (including 80–130% quick presets), motion (follow system “reduce motion” / full / reduced), dialog fade in/out, 3D visual effects, Solar System star bloom, street imagery overlay,
  appearance config can be exported / imported (JSON, validated item by item), one-click restore defaults (including all switches on this page)
- **Interface language**: Simplified Chinese / English / 日本語, same level as UI style, theme, etc.; switching takes effect immediately and persists,
  dates, numbers and relative time follow corresponding Intl conventions; Japanese UI uses locally bundled Noto Sans JP (`:lang(ja)` switches font stack),
  avoiding Japanese kanji falling back to Simplified Chinese glyphs. Language is an appearance-class setting, included in “Restore default appearance” and appearance config / full settings export/import
- **Full settings export / import** (bottom of appearance panel): one-click export of local preferences — appearance, map and layers (basemap and historical year, enabled layers, etc.), sidebar and detail panel width, followed cities,
  Solar System / macro economy / radio and other workspace preferences — as `ggip-settings-*.json`, import in another computer or another GGIP instance via “Import settings file”, first preview which groups will be applied (can uncheck groups),
  then write and refresh to take effect. **The file contains no keys, tokens or login credentials**: only whitelisted setting keys are exported; MapTiler / Mapillary key override items, self-hosted tile URLs etc. are explicitly excluded;
  each value is recursively sanitized (entire item dropped if property name looks like key / token / secret / password / cookie, URL parameters like `key=` stripped of value); import side re-applies the same whitelist and sanitization to file content, manually inserted keys will also be rejected.
  Content saved on server in backend “Keys” panel and local receiver connection info are not in browser, will not be exported, and must be configured in the new instance. Can check “Also export my data” to include pins, tactical plots and imported layers (off by default).
- **Unified notification banner**: temporary prompts such as too many layers (≥ 30 enabled at same time), Overpass and other layer query failures, 3D model tile load failures, TomTom not configured, etc.,
  no longer appear separately at bottom center of screen, but **slide in from right** at bottom-right of map (above history playback button, yielding to right toolbar); auto **slides out** after 10 seconds,
  hover pauses countdown and shows ×; at most 5 at same time, oldest slides out first when exceeded. When system “reduce motion” is on, switches to fade in/out.
- **Top bar real-time alerts (bell)**: located between layer group button and flight / vessel count. Every 2 minutes fetches **high-weight** entries from `/api/v1/macro/live/alerts`,
  hovering bell expands list: breaking news, conflict, humanitarian crisis, disaster, weather warning, health bulletin, cybersecurity, etc., each category has its own **accent color**,
  entries show level and score, source, time, “Locate” and source link, hovering “Weight basis” shows scoring reasons. First load only establishes baseline, no alarm;
  when new high-priority alerts appear later, different **alert sounds** play by type, emergency level also pushes a bottom-right banner. Bell panel can toggle sound, adjust volume (`ggip-sound`, migrates with “Full settings export”).
- **Source weighting** (`backend/app/services/alert_priority.py`): previously real-time intelligence stream was only sorted by time, with no weight. Now each item is scored 0–100 by
  “source credibility base score (Tier A official institutions: GDACS / USGS / WHO / NWS / CISA KEV / NVD / ACLED / ReliefWeb; Tier B mainstream media and open monitoring: UN News / Al Jazeera / NASA EONET / IODA;
  Tier C machine aggregation and community: GDELT / Hacker News) + structured severity (GDACS alert level, USGS magnitude, NWS severity / urgency, ACLED casualties, CVSS, etc.)
  + news keyword bonus (conflict, humanitarian crisis, disaster, casualties, breaking each count once, capped at 35) − time decay by type”,
  ≥ 75 emergency, ≥ 55 high, ≥ 35 medium. This is a heuristic for sorting and filtering, **not representing real impact or risk level of events**. ACLED conflict events and ReliefWeb humanitarian crises require configuration in “Keys” panel to connect,
  panel notes when not configured. Alert sounds are synthesized live with Web Audio (no audio files bundled), browser requires one click or keypress before sound can play.
- Light theme covers sidebar, location inspector, city photo card, standalone gallery, player, dialogs, charts and map controls; text and status colors use high-contrast palettes, custom accent color is auto-darkened to readable color (saved original preserved), switching theme does not change basemap or business layers.
- 3D visual effects switches: atmosphere glow, starfield (independent on/off and persisted); terminator is a regular layer switch
- Dialog fade in/out animation switch: controls transition animation when centered dialogs like “About” open/close
- Street imagery overlay low-zoom merge display switch: controls whether Mapillary overlay merges into cluster points/sequence lines at low zoom
- Sidebar “About”: dialog shows project icon, introduction and categorized source list

---
## Multilingual

The interface supports three languages, with **Simplified Chinese (zh-CN) as the base language**:

| Language | Code | Notes |
|----------|------|-------|
| Simplified Chinese | `zh-CN` | Base language. All project translation keys are defined here (`frontend/src/i18n/locales/zh-CN.ts`); any missing key falls back here |
| English | `en` | English; missing keys fall back to Chinese |
| Japanese | `ja` | Japanese; missing keys fall back to Chinese. Font uses Noto Sans JP |

**Switch locations**

- Sidebar “Appearance” → “Interface language” (same level as UI style, theme, three-option segmented button)
- Compact dropdown in top-right status area of home page (between system status and UTC clock)
- “Data Sources & Coverage” page header, top-right of sidebar “About” dialog also each have an entry
- Three languages each display in their own name: 简体中文 / English / 日本語

**Behavior conventions**

- First visit matches by `navigator.language`: `zh*→zh-CN`, `ja*→ja`, others → `en`
- Manual selection persists to `ggip-locale` in `localStorage` (`ggip-` prefix), and syncs `<html lang>` for `:lang()` font selection, accessibility and search engines
- Missing keys fall back to Chinese; in development, each missing key emits `console.warn` only once, for incremental completion
- Language setting is an appearance-class setting: included in “Restore default appearance”, appearance config (JSON) export/import, and registered in `settingsBundle` whitelist “Appearance” group (no keys)

**Implementation**

Self-built lightweight solution (no i18next):

- `frontend/src/i18n/`: `types.ts` (language union type and detection), `store.ts` (Zustand + persist),
  `engine.ts` (dot-path resolution, `{{name}}` interpolation, `Intl.PluralRules` pluralization, Chinese fallback + dev warning),
  `format.ts` (`Intl` date / number / relative time), `createI18n.tsx` (`useI18n` hook and `<html lang>` sync)
- Key type safety: `zh-CN.ts` is the key truth source, `en.ts` / `ja.ts` are declared as `DeepPartial<Translation>`,
  wrong or extra keys cause `tsc` errors, missing keys fall back to Chinese at runtime
- `catalogs/` stores three-language large tables indexed by stable IDs; components read values via `useCatalog` or `textOf` at render time, avoiding language fixed at module load. When adding a language, also extend `Trio` and catalogs and complete integrity tests.
- Language packs are statically imported by module, no extra chunk splitting.

**Adding a language**

1. Add language code and local display name in `Language` union type and `LANGUAGES` list in `frontend/src/i18n/types.ts`
2. Create `frontend/src/i18n/locales/<code>.ts`, declare as `DeepPartial<Translation>`, fill translations as needed
3. Register in `DICTS` in `frontend/src/i18n/engine.ts`; add mapping in `LOCALE_TAG` in `frontend/src/i18n/format.ts`
4. If the language needs a dedicated font, add `:lang(<code>)` font stack in `frontend/src/styles/index.css` and include font package
5. Run `npm run typecheck`, `npm test` in `frontend/`, and add terms in `docs/i18n-glossary.md`

**Glossary**: `docs/i18n-glossary.md` — three-language cross-reference; when unsure about professional terms (military symbols, meteorology, astronomy, aviation, maritime), keep English original name or abbreviation and register in “Undecided” section of that table.

**Hardcoded scan** uses `npm run i18n:scan`, add `-- --json` to export machine-readable list. Scan includes JSX text and some style or other code strings. Running `node scripts/audit-i18n-browser.mjs` in `frontend/` uses Puppeteer's existing local install in repo to reload by tab in 1920×1080 Chrome and sample text, accessibility attributes and overflow. Use `--firefox` to spot-check home, map and appearance, `--matrix` to check language/style/theme combinations, `--settings` to verify switching, refresh and settings import/export. Reports are written to `output/perf/i18n-phase5/` by default.

**Current coverage and limitations** include home, data sources page, map common UI, toolbar and basemap attribution, appearance, keys, agent, OSM query, space launch/recovery site catalog, status page source catalog (including three-language catalog lookup by Chinese base name), source→consumer topology, astro observation, Solar System workbench, space launch statistics and analysis, recon panel, nuclear strike/asteroid/water-power/plotting/spatial query/transport/water-power simulation, macro workbench, economy panel, energy zoning, climate panel, urban thermal environment, biology catalog, flight simulation instruments, image mosaic and regional export, online photos, street imagery, maritime buoys and LOCODE, map interaction measurement and other major workbenches. Remaining unmigrated text is concentrated in: Cesium controls, flight simulation (catalog built, wiring pending), tsunami/flood/storm simulation (catalogs built, wiring pending), some Simulation sub-panels, several map layer dialogs and scattered components; migrate in batches by remaining list from `npm run i18n:scan` (data catalog files follow “stable id + catalogs three-language mapping” pattern, and add integrity tests in `src/i18n/`). Japanese audit also checks exact matches of Chinese lexicon and Simplified glyphs without kana; exact-match list also includes Sino-Japanese homograph terms.

---

## Tech Stack
| Layer | Technology |
|-------|------------|
| Frontend | React 18 + TypeScript + Vite |
| Map | MapLibre GL JS 5 (globe projection + native custom WebGL layers) + deck.gl (3D road overlay) + milsymbol (tactical plotting military symbols) + satellite.js + mgrs |
| 3D | CesiumJS 1.146.0 (pinned exact version, lazy-loaded chunk, no ion; static assets served at `/cesium/` via Vite inline plugin) |
| Playback | hls.js (HLS/.m3u8 audio/video streams) |
| Icons | lucide-react (tree-shakeable ESM) |
| State | Zustand (with persist) |
| Backend | Python 3.11+ + FastAPI + Uvicorn |
| Spatial/Data | SQLAlchemy(async) + GeoAlchemy2 + Shapely + httpx |
| Database | PostgreSQL + PostGIS (optional) |
| Cache/Queue | Redis + Celery (optional) |
| Deployment | Docker / Docker Compose (optional) |

> Note: PostgreSQL/PostGIS, Redis, and Celery are all **optional**. When missing, backend degrades gracefully — most layer data is proxied in real time from external APIs and cached in memory, core map functions do not depend on database.

---

## Directory Structure

```
Global Geospatial Intelligence Platform/
├── start.ps1              一键启动（后端 + 前端）
├── stop.ps1              停止本地服务
├── README.md            本文档
├── .env / .env.example  环境变量与 API 密钥
├── backend/             FastAPI 后端
│   ├── app/
│   │   ├── main.py            应用入口（lifespan、CORS、路由挂载）
│   │   ├── config.py          配置（pydantic-settings，读取根 .env）
│   │   ├── api/
│   │   │   ├── router.py      路由聚合
│   │   │   ├── websocket.py   WebSocket + Redis pub/sub
│   │   │   └── v1/            aircraft/atc/broadcast/hfradio/weather/map/
│   │   │                     places/ships/routes_net/osint/space/transport/
│   │   │                     recon/economy/humanitarian/status/
│   │   │                     simulation（核打击）+ earthquake_simulation/
│   │   │                     flood_simulation/tsunami_simulation/
│   │   │                     wildfire_simulation/storm_simulation/
│   │   │                     evacuation_simulation + mcp_catalog（MCP 能力目录）
│   │   │                     + localdata（本地数据与区域数据集）
│   │   │                     …（v1 下共 38 个端点模块）
│   │   ├── services/          opensky/openmeteo/aisstream/nominatim/
│   │   │                     nuclear_effects/earthquake_effects/flood_effects/
│   │   │                     tsunami_effects/wildfire_effects/storm_effects/
│   │   │                     evacuation_effects/track_recorder
│   │   │                     local_data（固定清单数据集与本地优先读盘）/
│   │   │                     region_data（按选区派生的区域数据集）/
│   │   │                     camera_archive（监控快照归档与保留淘汰）/
│   │   │                     awc（NOAA/NWS 航空气象：全球 METAR 快照索引、SIGMET、TAF）
│   │   │                     …（共 42 个服务模块）
│   │   ├── models/ schemas/    SQLAlchemy 模型与 Pydantic schema
│   │   ├── core/              database / redis / celery_app
│   │   ├── tasks/             ingestion / cleanup（Celery）
│   │   └── scripts/           seed / keep_alive
│   ├── requirements.txt
│   └── alembic.ini            数据库迁移
├── mcp_server/          MCP 服务器（独立进程，供 AI Agent 接入）
│   ├── server.py              stdio 入口、令牌校验、工具注册
│   ├── guard.py               工具组授权 + 调用配额 + 统一错误信封
│   ├── context.py             共享上下文与能力目录缓存
│   ├── envelope.py            响应信封（契约见 docs/mcp-contract.md）
│   ├── backend_client.py      后端 HTTP 客户端与错误归一
│   ├── tokens.py quota.py     访问令牌持久化 / 滑动窗口配额
│   ├── calllog.py             工具调用上报（供「智能体」面板实时显示）
│   ├── exportformats.py       ASCII Grid / KML 生成（与前端实现交叉校验）
│   ├── geoutils.py            球面距离与代表点
│   └── tools/                 discovery / fetch / terrain / timeseries /
│                             simulation / analysis / presentation
├── frontend/            React + Vite 前端
│   └── src/
│       ├── App.tsx main.tsx
│       ├── components/
│       │   ├── MapView/       全部地图图层与交互（108 个组件，另有 10 个测试文件）
│       │   ├── Layout/        Sidebar（21 个面板）/Header/StatusBar/DetailPanel/
│       │   │                  CityWatchBar（关注城市）/AirportWeather（机场实测气象）/OnlinePhotos
│       │   ├── Simulation/    核打击 + 地震/洪水/海啸/野火/风暴/人员疏散推演面板
│       │   ├── Recon/         RECON 网络情报面板
│       │   ├── Analysis/      密度/覆盖/交通/天文/航空气象分析区块
│       │   ├── Activity/      「动态」变化增量面板
│       │   ├── LocalData/     「本地数据」面板 + 按区域下载区块
│       │   ├── Cesium/        三维地球工作区：CesiumWorkspace/场景/图层控制/飞机·卫星·地形·3D Tiles 图层
│       │   ├── Climate/ Power/ Keys/ Agent/ Space/ Surveillance/
│       │   ├── Broadcast/ Economy/ ATC/ Appearance/ Landing/ common/
│       ├── store/            mapStore/reconStore/dataStore/broadcastStore/
│       │                    analysisStore/appearanceStore/uiStore/feedStore/
│       │                    replayStore/simulationStore/earthquakeStore/floodStore/
│       │                    tsunamiStore/wildfireStore/stormStore/
│       │                    evacuationStore/evacuationProgressStore/
│       │                    plotStore/plotUiStore（战术标绘）/taiwanAdizStore（台海周边军事活动）/
│       │                    geoSatStore（静止卫星云图）/hypsoStore（分层设色地形）/
│       │                    rainPathStore（雨滴流向）/localDataStore（本地数据与区域数据集）/
│       │                    cameraViewerStore（监控画面查看器）/engineStore（MapLibre↔Cesium 引擎切换）
│       ├── utils/             particleSim/frameScheduler/flowScales/landMask（粒子引擎）、geoSat、polarCap、
│       │                    cesium/（相机换算、地形、底图、大地水准面、滚轮缩放等纯函数）
│       ├── api/ hooks/ styles/ types/
│       └── ...
├── database/            PostGIS 初始化 SQL
├── infra/              docker-compose 与运维配置
└── docs/               架构与数据源文档
```

---

## Quick Start (Local Development, Recommended)

### Requirements

- Python 3.11+
- Node.js 20+
- (Optional) PostgreSQL + PostGIS, Redis — for persistence and real-time push; missing does not affect core map functions

### One-click start

Open PowerShell in the project root:

```powershell
.\start.ps1
```

The script will automatically: environment self-check → install backend/frontend dependencies as needed → start backend (uvicorn --reload, :8000) and frontend (vite, :5173) in two separate console windows.

Common parameters:

```powershell
.\start.ps1 -Install       # Force npm install first
.\start.ps1 -NoFrontend    # Start backend only
.\start.ps1 -NoBackend     # Start frontend only
.\start.ps1 -Port 8080     # Custom backend port
```

Stop: close the two popped-up windows, or run `.\stop.ps1`.

### Manual start

```powershell
# Backend
cd backend
python -m pip install -r requirements.txt   # first time
python -m uvicorn app.main:app --reload --port 8000

# Frontend (another terminal)
cd frontend
npm install                                  # first time
npm run dev
```

### Access

- Frontend UI: `http://localhost:5173`
- API docs (Swagger): `http://localhost:8000/docs`
- Health check: `http://localhost:8000/api/v1/health`

### Environment variables and API keys

Copy the template and fill as needed (all have free tiers; leave empty and corresponding layer will be unavailable, other functions work normally):

```powershell
Copy-Item .env.example .env
```

> You can also skip editing `.env` and fill/change keys directly in sidebar “Keys” panel — supports configuring multiple
> keys for the same source with auto-rotation on quota exhaustion, and UI-filled keys take priority over static config in `.env`.
>
> **MET Norway, key-free** in weather multi-source validation and official Sun/Moon events requires no configuration; the two items in table below only need to be filled when
> OpenWeatherMap One Call and QWeather are needed for validation/fallback/official warnings. QWeather “Real-time Weather Warning v1”
> uses JWT (`Authorization: Bearer`) per official docs; API Key may not be accepted by that new interface.

| Variable | Purpose | Apply |
|----------|---------|-------|
| `OPENWEATHER_API_KEY` / `VITE_OPENWEATHER_API_KEY` | Weather overlay tiles; backend reuses same key to call One Call 3.0 for multi-source live validation and failure fallback (One Call requires separate subscription, 1000 calls/day free) | openweathermap.org/api |
| `QWEATHER_API_HOST` / `QWEATHER_API_KEY` | QWeather multi-source live validation and failure fallback; Host is the dedicated API Host in console “Settings”, credential can be API Key or EdDSA-signed JWT | dev.qweather.com |
| `VITE_MAPTILER_API_KEY` | High-quality satellite/terrain/street basemaps | maptiler.com/cloud |
| `VITE_MAPILLARY_API_KEY` | Street imagery overlay layer (client key, same model as MapTiler, supports comma-separated multi-key rotation) | mapillary.com/dashboard/developers |
| `AISSTREAM_API_KEY` | Ship AIS real-time data | aisstream.io |
| `ACLED_USERNAME` / `ACLED_PASSWORD` | Armed conflict events layer (data used per ACLED EULA, not provided to AI agent via MCP) | acleddata.com/register |
| `RELIEFWEB_APPNAME` | Humanitarian crisis layer (approval required) | apidoc.reliefweb.int |
| `FRED_API_KEY` | 22 US macro indicators in Economy panel | fredaccount.stlouisfed.org/apikeys |
| `EIA_API_KEY` | Crude oil / natural gas prices in Economy panel | eia.gov/opendata/register.php |
| `BING_MAPS_API_KEY` | Bing Maps satellite imagery basemap | bingmapsportal.com |
| `OPENSKY_USERNAME` / `OPENSKY_PASSWORD` | Raise flight data quota (leave empty for anonymous) | opensky-network.org |
| `OPENSKY_CLIENT_ID` / `OPENSKY_CLIENT_SECRET` | Airport arrival/departure flight list (OAuth2, endpoint degrades when empty) | opensky-network.org/api |
| `GEONAMES_USERNAME` | GeoNames place search, nearby populated places and place details; free username requires CC BY 4.0 attribution | geonames.org/login |
| `NVD_API_KEY` | Raise RECON CVE query quota (keyless limit 5 req/30 sec) | nvd.nist.gov/developers/request-an-api-key |
| `FIRMS_MAP_KEY` | Active fire hotspots (FIRMS, near-real-time thermal anomalies) | firms.modaps.eosdis.nasa.gov/api/map_key |
| `TIANDITU_API_KEY` | Tianditu official boundary annotation layer + satellite imagery basemap (both proxied by backend, key not sent to browser; domestic imagery uses GCJ-02 offset) | console.tianditu.gov.cn |
| `TOMTOM_API_KEY` | Road traffic flow tiles + traffic incident search | developer.tomtom.com (no credit card required for registration) |
| `TRANSITLAND_API_KEY` | Global bus/metro network (static route network + real-time vehicle positions) | transit.land/documentation/rest-api |
| `RECON_ALLOW_PRIVATE` | Allow RECON to probe your own internal network assets (private networks denied by default) | —— |

---

## API Endpoint Overview

All business APIs are under `/api/v1` prefix. Full interactive docs at `http://localhost:8000/docs`.

| Group | Prefix | Description |
|-------|--------|-------------|
| Aviation | `/api/v1/aircraft` | Real-time flights, single aircraft detail (including adsbdb aircraft type), historical track, airport arrivals/departures, stats |
| European traffic volume | `/api/v1/eurocontrol` | `/years` (available years and years already downloaded locally), `/traffic?year=&start=&end=&top=` (daily airport traffic summary for a year: daily series, airport ranking, totals, with `ifr_note` and `ifr_basis_note` caliber notes). Upstream failure returns 502 |
| Location codes | `/api/v1/locode` | `/search?q=&function=&country=&limit=&offset=` (UN/LOCODE search, at least one of three conditions required, otherwise returns empty with explanation; response includes function facet and coordinate coverage), `/{code}` (exact lookup by 5-char code). Returns 502 when upstream download fails and no local copy |
| Aviation weather | `/api/v1/aviation` | `/global-traffic` (OpenSky summary), `/airports/search` (OurAirports keyword search), `/airports/browse` (airport browse: by relevance with keyword, otherwise top N by “popular” heuristic, supports type/country/scheduled/IATA filters and offset pagination; response includes `sort`, `popularity_note` and country facet, **“popular” caliber must be shown as-is, must not be rewritten as passenger traffic ranking**), `/metar?ids=` (specified airport live METAR, reads global snapshot index, 0 extra upstream requests), `/metar/global` (full flight-category point layer; **stations without explicit category not included in element set**), `/sigmets` (active SIGMET hazard polygons, unclosed rings auto-closed), `/taf?ids=` (TAF raw text), `/summary` (category distribution + hazard type distribution + IFR/LIFR airport list; when SIGMET fails alone attaches `sigmets_error`, does not fail whole endpoint). When upstream unavailable and no historical snapshot, returns **502** with reason, does not return empty set pretending “no weather” |
| ATC | `/api/v1/atc` | `/airport` (LiveATC audio), `/vatsim` (online controller positions) |
| Broadcast | `/api/v1/broadcast` | Radio search/nearby/popular, Shoutcast, stream resolve, TV channels (iptv-org + Free-TV) |
| HF | `/api/v1/hf` | `/receivers` (KiwiSDR receivers), `/nearby`, `/bands` (frequency quick reference) |
| Humanitarian | `/api/v1/humanitarian` | `/acled` (armed conflict events), `/reliefweb` (disasters), `/who` (disease outbreaks), `/osm-disaster` (OSM disaster extent) |
| Macro | `/api/v1/macro` | `/catalog`, `/snapshot?country=&year=`, `/compare?countries=&indicator=&year=` (explicit year or latest common year), `/series?country=&indicator=&start=&end=`; full economy catalog, WDI official 48 indicators (economy/population/transport + health 10, technology 8, education 9, each with domain tag; includes poverty rate, Gini, life expectancy, drinking water/sanitation coverage and other livelihood indicators) and same-year birth/death count estimates; `/organizations` and `/organizations/{id}?year=` provide current organization members and same-year coverage stats; `/risks?country=&days=1|7|30` provides recent conflict, disease and disaster evidence and coverage analysis; `/live?bbox=` provides real-time macro situation aggregation (second-level flights/vessels + minute-level quakes/cyclones/fires/outages/disasters + **daily or slower** financial markets/energy/cyber: NASDAQ, Treasury average interest rate, federal debt, WTI/Brent crude, CISA KEV vulnerability count, each with daily change and mini trend; **observed values not full volume, daily not real-time trading, failure/unconfigured not written as 0**); `/live/feed?hours=&categories=&limit=` provides real-time intelligence feed (news/tech/disaster/health/nature/earthquake/outage/vulnerability, reverse chronological, **news is machine-filtered unverified, source rate limits and failures marked as-is**); missing and failed shown independently, no mixed-year ranking |
| Human development | `/api/v1/hdi` | `/catalog`, `/countries`, `/series?iso3=&indicator=hdi|ihdi|gnipc|le|eys|mys&start=&end=`, `/snapshot?iso3=&indicator=&year=`, `/compare?countries=&indicator=&year=`; UNDP 2025 HDR real years, units and official global aggregates, local-first, download on demand when missing; HDI/IHDI are development indices, missing kept as null |
| Livelihood and governance | `/api/v1/livelihood` | `/catalog`, `/snapshot?country=&year=&family=wdi|wgi|all`, `/series?country=&indicator=&start=&end=`, `/compare?countries=&indicator=&year=`; 6 WDI items, 4 WGI items, same-year comparison and standard error, 90% interval, source update date and missing status |
| Economy | `/api/v1/economy` | `/treasury`, `/worldbank`, `/trade` (keyless), `/fred`, `/energy` (key required) |
| Energy | `/api/v1/power` | Power: `/us/regions`, `/uk`, `/zones` (keyless), `/us?ba=` (EIA key required). Oil/gas/fuel: `/fuels/us` (natural gas storage/crude production/coal production, single upstream failure does not affect others), `/fuels/imports` (country-level sources only). Global structure: `/world/countries`, `/world/energy` (five-type composition + primary energy series, **MTOE only, no mixing TJ/QBTU**), `/world/owid/{countries,series,compare}`, `/world/wb`. Renewable resources: `/resource?lat=&lon=` (two sources fetched separately, 502 only when both fail with individual reasons). Power plant inventory: `/plants`, `/plants/facets` (WRI snapshot library, **not real-time**, capacity data as of 2000–2019) |
| Ocean | `/api/v1/ocean` | `/buoys` (NOAA NDBC buoys/fixed stations: station table + latest **in-situ** observations, `types=` filters station type, ~10 min update, keyless) |
| Land transport annual stats | `/api/v1/economy/transport/eurostat` | Eurostat European passenger/freight transport, mode share and transport infrastructure annual data; each indicator independently marked with status and source, not global totals |
| Eurostat | `/api/v1/eurostat` | `/maritime-goods?country=&direct=` (port cargo throughput, thousand tonnes), `/aviation?country=&kind=` (passenger/freight, `country` required; **official statistics, not real-time, maritime lag ~10/16 months**), keyless |
| UNCTADstat | `/api/v1/unctad` | `/lsci?country=`, `/plsci?port=` (liner/port connectivity index, quarterly, **2023 Q1 = 100 baseline**; country uses UN M49 numeric code), keyless |
| Ocean observations | `/api/v1/argo` | `/floats` (global active Argo float latest positions, `lat/lon/radius_km/ocean` filters), `/floats/{wmo}` (single float temperature/salinity depth profile); **not real-time vessel position, ~10 days per report**, keyless |
| Biodiversity | `/api/v1/gbif` | `/search?q=&taxon_key=&country=&lat=&lon=&radius_km=` (species occurrence records, `limit`≤300; **aggregated library has sampling bias, does not represent complete distribution**), `/species/{name}` (scientific name→taxonomy key), `/species/suggest?q=&rank=&limit=` (taxonomy suggestion — **suggest matches scientific names only**, on zero hit auto-falls back to GBIF full-text search and returns `fallback=true` marked as-is, can match common names like “cat”, match is prefix logic, order not representing popularity), `/taxon/{key}` (single taxon detail: full rank chain, naming info, child counts and vernacular names from multiple sources), `/taxon/{key}/children` (direct child taxa, supports stepwise drill-down), `/taxon/{key}/redlist` (**IUCN Red List threatened category**, relayed via GBIF; most taxa not assessed — upstream confirms no assessment record returns 204, `category`/`code` null as-is, missing ≠ no threat), `/taxon/{key}/media` (species images, only displayable StillImage returned; `license`/`credit` returned per item, null when publisher not marked, not fabricated), `/facets?taxon_key=&facet=country|year|month|basisOfRecord&limit=` (**occurrence record facet stats**, `facet` whitelist; `sample_count` is denominator sample size, may be -1; reflects sampling intensity not species individual count); **taxonomy from GBIF backbone, not official authoritative checklist; vernacular names from multiple sources**, keyless |
| Marine occurrence records | `/api/v1/obis` | `/occurrence?scientificname=&aphia_id=&limit=&offset=` (**marine species occurrence record** search: WoRMS scientific name like match or AphiaID; `total` is upstream exact total; upstream extra environment context (`sst`/`sss`/`bathymetry`/`shoredistance`, negative values are “no value” sentinels) stripped and not passed through, `flags` quality hints returned as-is; **marine sampling bias is extreme — survey routes/nearshore/major contributing country waters have many records, inland and deep sea near blank, more records ≠ more species, does not represent complete distribution**), keyless |
| Bio overview stats | `/api/v1/bio` | `/stats` (bio section home **global KPI + taxon distribution**: GBIF occurrence/dataset counts, OBIS marine record count, iNaturalist observation and species counts, and iNat 13 iconic taxon groups descending by observation count; **record counts reflect sampling effort and data contribution, not species total or true biodiversity**, three library calibers not comparable; GBIF backbone taxonomy total not provided as exact value by this endpoint so not fabricated; single source failure returns that metric as `null`+`status=failed` **not written as 0**, group failure only that group null; overall cache 6 hours, groups 24 hours), keyless |
| Citizen science observations | `/api/v1/inat` | `/observations?taxon_name=&q=&quality_grade=&lat=&lon=&radius_km=&limit=` (**iNaturalist observation search**; `quality_grade` (research/needs_id/casual) is community consensus grade, **not official authoritative identification**, returned per record; threatened species coordinates are **officially obscured public version**, `obscured`/`geoprivacy`/`taxon_geoprivacy` returned as-is and must be noted honestly; unlicensed (all rights reserved) `license_code` is null not fabricated; `total_results` is exact total), keyless |
| Marine checklist | `/api/v1/worms` | `/aphia/{aphia_id}` (single WoRMS authoritative record: `status=accepted` accepted name; `unaccepted` synonym with `unacceptreason` and current valid name `valid_name`; AphiaID not existing returns `record=null` (upstream 404, **“no such record” ≠ failure**); habitat bits 0/1 preserved as-is, `isExtinct` may be null), `/match?name=&marine_only=` (name like fuzzy match, `match_type` returned as-is, up to 5 candidates, zero match is normal empty); **covers marine taxa only**, keyless |
| Hydrology | `/api/v1/nwis` | `/current?sites=&parameter=` (US real-time discharge/stage/water temp, **US only**), `/sites?huc=&parameter=` (list sites by HUC basin), keyless |
| Administrative divisions | `/api/v1/gadm` | `/countries` (ISO3 list), `/{iso3}?level=0..3` (country/province/city/county boundary GeoJSON; **third-party compilation, does not constitute official territorial claim**), keyless |
| Population - World | `/api/v1/worldpop` | `/subtypes`, `/catalog?iso3=&subtype=` (yearly population **raster** catalog: DOI/license/download links; **does not provide point population value, model estimate**), keyless |
| Population - US | `/api/v1/census` | `/states`, `/counties/{fips}` (2020 decennial census state/county total population, **requires free CENSUS_API_KEY**, returns enabled=false when unconfigured) |
| Conflict events | `/api/v1/ucdp` | `/search?country=&year=&type=` (armed conflict events, local dataset), `/summary`, `/facets`; **only includes conflicts with ≥25 deaths/year, death counts are UCDP estimates and may be revised, coordinates degrade with precision, covers 1989–2023** |
| Air quality | `/api/v1/openaq` | `/parameters` (pollutant id → name/units reference table), `/locations?lat=&lon=&radius=&iso=&parameters_id=&limit=` (monitoring station search), `/locations/{id}/latest` (station latest measured readings, pollutant name/units supplemented); **global in-situ station aggregation, coverage varies by reporting, no station found ≠ air meets standard; different pollutant values cannot be converted to AQI across pollutants; -9999 no-data sentinel treated as missing; requires free OPENAQ_API_KEY, returns enabled=false when unconfigured** |
| Geocoding | `/api/v1/opencage` | `/forward?q=&limit=&language=&countrycode=` (place name→coordinates), `/reverse?lat=&lon=` (coordinates→place name); **third-party data (OSM contributors etc.), does not constitute official territorial claim; confidence is confidence (0~10) not precision in meters; no result (total_results=0) and upstream failure are different things; requires free OPENCAGE_API_KEY (2500 calls/day), returns enabled=false when unconfigured** |
| GeoNames places | `/api/v1/geonames` | `/search?q=&country=&featureClass=&limit=&startRow=` (place/feature search), `/nearby?lat=&lon=&radius_km=` (populated places near map center), `/features/{geoname_id}` (reference details such as population/elevation/timezone); parallel to Nominatim and OpenCage, does not replace existing search; requires GeoNames username in “Keys” panel, short-circuits when unconfigured; quota 10,000 credits/day, 1,000 credits/hour, nearbyPlaceName costs 3 credits per request, other requests in this feature cost 1 credit each; CC BY 4.0 attribution to GeoNames |
| Urban thermal environment | `/api/v1/urban-thermal` | `/inputs?lat=&lon=&radius_km=&date=` or `?bbox=w,s,e,n` (manual selection, one of two; keyless, assembles land use/OSM/weather/SST/DEM real inputs; cold start may take 30–60 seconds) |
| Global climate | `/api/v1/climate` | `/overview` (CO2/CH4/N2O, global temperature anomaly, ERA5 temperature, OISST sea temperature, Arctic sea ice, ocean heat content, global emissions; sea level has no reliable source yet, marked as-is), `/series/{id}`, `/emissions/top`, `/air-quality` (40 cities PM2.5/US AQI, Open-Meteo CAMS model values); data cached to `backend/data/local/` on first access |
| Historical typhoons | `/api/v1/typhoons/history` | `/status` `/search` `/seasons` `/{sid}`; data is NOAA IBTrACS v04r01 from 1980 to present (~4800 storms), must first download and build local index in “Local Data” tab (~144 MB, ~35 MB after build) |
| Local data | `/api/v1/localdata` | `/datasets` (fixed manifest + regional dataset summary; each item has `kind`=file/online and `group`, includes `space` group global historical launch archive and JPL DE440 planetary ephemeris — latter is 119MB static archive, skyfield ephemeris handle auto-released before delete, planetary phenomena section takes effect immediately after download), `/datasets/{id}/download` (regional dataset means “regenerate”), `/progress` `/check` (compare upstream ETag, normalized strong/weak ETag comparison; when derived data cannot get upstream version returns null with reason), `DELETE /datasets/{id}`, `POST /regions` (create regional dataset by `data_type`=admin/roads/elevation + `bbox` (+optional `polygon`, `place`), span limit 3°). Download/check/delete for online basemap resources (`kind=online`) all return 400 with reason |
| Weather | `/api/v1/weather` | Current/forecast (`timezone=auto`, 48-hour meteogram hour axis is true local time at that lat/lon), ocean grid, sea ice, tide, `/location-detail` (weather+hydrology+geology aggregation), `/light-pollution`, `/point-history` (same-date yearly comparison at point: 15-year baseline + current year measured extended by 16-day forecast, Open-Meteo Archive/Forecast API, cached by lat/lon), `/sounding` (model sounding Skew-T: surface + 19 standard pressure levels temperature/dewpoint/wind speed/direction profile, Open-Meteo Forecast API, cached by lat/lon for 30 minutes), `/sources/compare?lat=&lon=` (**multi-source live validation**: concurrently returns Open-Meteo, MET Norway / Yr (keyless), OpenWeatherMap One Call 3.0, QWeather four normalized readings and temperature deviation; single source failure/unconfigured key does not affect others, endpoint always 200; cache 10 minutes, MET Norway also respects upstream `Expires` and does not refetch early). Also provides `/alerts?lat=&lon=` (**official weather warnings**: Open-Meteo explicitly does not provide warnings, this endpoint concurrently aggregates OpenWeatherMap One Call `alerts` and QWeather “Real-time Weather Warning v1”; old v7 warnings retired 2026-10-01, new interface needs JWT + dedicated API Host; endpoint always 200, no warnings/unconfigured key/single source failure all return empty list) and `/astronomy?lat=&lon=&date=&offset=` (**official Sun/Moon events**: MET Norway Sunrise 3.0 keyless, moonrise/moonset and azimuth, moon transit altitude, JPL ephemeris moon phase angle, solar transit/midnight, supplements local approximate calendar; CC BY 4.0 / NLOD, cached 3 hours per official requirement). When Open-Meteo is wholly unavailable `/current` falls back in OWM → QWeather → MET Norway order (MET Norway keyless, works with zero config), `source` field marks true source |
| Map | `/api/v1/map` | Layer metadata, basemap styles, `/tile/traffic-flow` (TomTom traffic tile proxy), `/traffic-incidents` (TomTom incident search), `/tile/tianditu-boundary/{z}/{x}/{y}.png` (Tianditu official boundary annotation), `/tile/tianditu-satellite/{z}/{x}/{y}.jpg` (Tianditu satellite imagery, domestic GCJ-02 offset) |
| Places | `/api/v1/places` | Place search (`/search` single-source Nominatim / `/search-all` multi-source aggregation: Nominatim+Photon+GeoNames+OpenCage / `/search-historical` OpenHistoricalMap historical search, with feature validity period `period`), reverse geocoding, nearby POI, `/navaids` (OurAirports navaid search, VOR/DME/NDB/TACAN), `/navaids.geojson` (global ~11k navaid/beacon GeoJSON map layer), `/waypoints.geojson` (US airway waypoints ~32k, FAA CIFP, must first download in “Local Data”) |
| Ships | `/api/v1/ships` | Real-time AIS positions and details; `/finland` (Finland EEZ live ship positions, Digitraffic/Fintraffic, keyless) |
| Routes | `/api/v1/routes` | Air/sea routes, chokepoints |
| Intelligence | `/api/v1/osint` | Fire hotspots/earthquakes/volcanoes/buildings/power grid/GDELT/conflict/OONI/sanctions search/regional elevation grid export/restricted Overpass query/`/population-nearby?bbox=` (selected area OSM settlement population reference, with estimate flag, for crowd estimation tool) etc.; surveillance cameras also have `/cctv` (snapshot+live merged), `/cctv/live` (local live list only, instant open), `/cctv/snapshot` (image proxy, with `download=1` direct save, and “view means archive”), `/cctv/history` (list frames archived by this platform + whether source supports upstream native history), `/cctv/history/frame` (get archived frame), `/cctv/history/upstream` (trace back upstream by time, currently only Singapore LTA), `DELETE /cctv/history` (clear camera archive). Image proxy has strict host whitelist (measured seeds + live camera list self-maintained), and forbids redirects to hosts outside whitelist |
| Raindrop flow | `/api/v1/terrain` | `/rain-path` (one-shot), `/rain-path/stream` (NDJSON progress stream: progress → result → context), `POST /rain-path/context` (rivers/lakes-reservoirs/admin areas along path, Overpass + Nominatim) |
| Geostationary satellite cloud | `/api/v1/weather/geosat` | `/latest` (latest available time for each GIBS product, reads GetCapabilities and caches 10 minutes; tiles connected directly by browser to GIBS) |
| Lightning | `/api/v1/weather/lightning` | `/strikes?minutes=&since=&bbox=` (Blitzortung real-time lightning points, incremental by `since`), `/stats?minutes=` (time-bin frequency, near 1/5 min rate, 1° hotspot grid, rough zoning, location quality), `/near?points=`; also `/api/v1/aviation/lightning-impact?radius_km=&minutes=` (lightning around scheduled flights/large airports, graded by 8/25 km). Backend **connects on demand**, disconnects after 15 minutes with no queries, stats only cover since receiving started; volunteer network coverage uneven, counts are relative activity; **non-commercial use only** |
| Heliospheric space weather | `/api/v1/space/solar-system/heliosphere` | `/events?start=&end=` (≤ 60 days: DONKI CME most accurate analysis + WSA-ENLIL per-target arrival, flares, SEP, interplanetary shocks, chained into event chains by association), `/conditions?start=&end=` (hourly solar wind speed, proton density, Bz and Kp: OMNI2 preferred, recent days use SWPC real-time, source marked per item), `/xray?at=` (within 7 days GOES measured, earlier reconstructed by DONKI flare class and start/end time, `approx=true`), `/scales` (NOAA current and 24-hour R/S/G). Upstream failure returns 502 and states it does not mean no event |
| Gravity field | `/api/v1/space/solar-system/gravity` | `/{moon|mars}?kind=freeair|geoid`: 1° global free-air anomaly (mGal) or geoid (m) synthesized on backend from NASA PDS spherical harmonic coefficients (GRGM1200A first 180 degrees / JGMRO_120F), int16×10 base64 encoded, with stats and strongest positive/negative anomalies; coefficients cached locally after first streaming download |
| Small-body belts | `/api/v1/space/solar-system/belts` | JPL SBDB Query API: all numbered asteroid semi-major axis histogram, H < 14 asteroids and all TNO elements (base64 Float32), TNO dynamical class counts, e > 0.98 comet 1/a; raw results cached 30 days to `backend/data/local/belts/` |
| Astrodynamics | `/api/v1/space/solar-system/dynamics` | `/porkchop?origin=&target=&dep_start=&dep_end=&tof_min=&tof_max=&n=` (DE440 + vectorized Lambert, C3 / arrival v∞ / total Δv grid, n ≤ 200, departure span ≤ 3 years, 1950–2050), `/transfer?origin=&target=&dep=&arr=` (single transfer orbit sample points), `/missions` (real mission launch/arrival dates and launch sites, no unverified official C3 recorded), `/flybys/{craft_id}` (route energy sequence + flyby/orbit insertion geometry, Horizons fine sampling, disk cache 7 days) |
| Land mask | `/api/v1/weather/land-mask` | 0.25° global land bitmap raw bytes (1440×720, row-major, high bit first, row 0 is 90°N; ETag/304, `X-Mask-*` headers give dimensions), for ocean current/wave particles to avoid land; depends on local base data `ne_50m_admin_0_countries`, returns 503 with reason when missing |
| Taiwan ADIZ activity | `/api/v1/osint/taiwan-adiz` | `/meta` (optional dates + daily numbers + attribution statement), `/reference` (ADIZ/median line), `/activity?start=&end=` (activity areas/balloon tracks + interval totals, up to 366 days) |
| Transport | `/api/v1/transport` | PortWatch port throughput/chokepoint daily/interruption events, Netherlands transit, Finland trains and road sensors, `/transit/feeds` `/transit/network` `/transit/feed-vehicles` (Transitland global bus/metro: feed search/static route network/real-time vehicles) |
| Recon | `/api/v1/recon` | DNS / IP intelligence / WHOIS / SSL / CVE / wallet (BTC·ETH + OFAC comparison); `/threat/kev` (**CISA Known Exploited Vulnerabilities** catalog: overview stats + entries descending by dateAdded, with ransomware/forensics/remediation deadline flags, `days`/`limit` filters), `/threat/recent` (**NVD recent N days newly published CVE**, `days`/`limit`/`severity`, keyless rate limit 5 req/30s, lifted with NVD_API_KEY) |
| Space | `/api/v1/space` | Satellites, launch sites, aurora, launch events; `/launch-archive` historical launch archive (local static snapshot, search by launch site/era/result/keyword) and `/launch-archive/sites` launch site summary; `/solar/realtime` primary probe solar wind/magnetic field, `/solar/history` multi-year OMNI and high-speed intervals, `/solar/events` monthly read of annual solar event catalog, `/solar/cycle` sunspot/F10.7, `/solar/irradiance` point historical daily total irradiance; `/astro/light-pollution/sites` batch light pollution stats for global 33 ground astronomy research sites (filter by type, dark→bright sort, level distribution, 6-hour cache, reuses `/weather/light-pollution` single-point sampling caliber); `/astro/planets` planetary apparent positions (local JPL DE440 ephemeris + skyfield offline calculation, observer apparent RA/Dec/altitude-azimuth/phase/illuminated fraction/Müller approximate apparent magnitude/subpoint, zero network no key, graceful 503 when ephemeris missing); **`/solar-system/*` (Solar System workspace)**: `/positions` `/orbits` compute heliocentric ICRF positions and historical trajectory samples up to selected time from local DE440 (512 points per body, not Kepler approximation), `/spacecraft` `/spacecraft/{id}/trajectory` `/small-body` concurrently fetch deep-space spacecraft and small-body vectors via JPL Horizons (cached 10 minutes by params), `/spacecraft-positions` continuous spacecraft positions by locally interpolating monthly-prefetched Horizons windows written to disk (zero upstream requests during playback), `/catalog` target catalog (built-in fact table + JPL orbital element snapshot + local data panel copy, usable offline), `/bodies/{id}` target detail (includes position availability, no fabricated coordinates), `/tracks` DE440 trajectory parameterized cache, `/close-approaches` fetch JPL CNEOS CAD close approaches within 0.05 AU in next 60 days (keeps 3σ distance interval; upstream zero result returns empty list not error), `/assets` texture/glTF asset manifest and `/assets-file` whitelist file service (path traversal rejected, 404 when not placed), `/orbiters/{moon|mars}` Moon/Mars orbiter subpoint windows and inertial position/velocity (Horizons, sampled by period), `/earth-satellites` curated Earth-orbit major satellites and space station TLE catalog (CelesTrak, no nav constellations); Moon/Mars surfaces use NASA/JPL Solar System Treks WMTS imagery and construct ellipsoid by body true radius |
| Simulation | `/api/v1/simulation` | Nuclear strike simulation + `/earthquake` `/flood` `/tsunami` `/wildfire` `/storm` `/evacuation` `/utility` `/asteroid` eight disaster/event simulation sub-routes |
| Status | `/api/v1/status` | Service health, 42 external data source availability probes |
| Keys | `/api/v1/keys` | Source key registry/fill status, manual save/clear, health test, rotation |
| News | `/api/v1/news` | Aggregated feed `?category=&region=&lang=&country=&q=&hours=`, `/sources` (source catalog and health status), `/by-country` (country-aggregated GeoJSON); AI-oriented projections: `/headlines` (title/link/source/time only, can sort by multi-source corroboration and dedupe by event), `/story?cluster_id=` (multi-source reports for same event), `/article?id=` (extract original article body by entry id, ≤8000 chars), `/mcp-sources` |
| AI Assistant | `/api/v1/agent` | `/chat/settings`, `/chat/sessions` (session CRUD), `/chat/sessions/{id}/messages` (SSE streaming reply), `/chat/sessions/{id}/stop`; `/briefs/world`, `/briefs/country` (AI news briefs); `/presets`, `/connections` (model connection CRUD, set default, `/{id}/models` pull model list, `/{id}/test` connectivity and tool-call test) |
| MCP | `/api/v1/mcp` | `/catalog` (AI Agent capability catalog: machine-readable declaration of 14 data domains / 155 layers), `/tokens` (access token issue/revoke), `/calls` (call audit log), `/focus` (map focus and annotation pushed back by Agent); real-time push see `/ws/mcp/calls`, `/ws/mcp/focus` |
| Real-time | `/ws/*` | WebSocket flight/weather push (requires Redis) |

Livelihood API: /api/v1/livelihood/{catalog,snapshot,series,compare}; UNDP API: /api/v1/hdi/{catalog,countries,snapshot,series,compare}. WGI uses current official GOV_WGI_*.EST/.SE, does not mix old codes, percentiles and absolute scores.

---

## Data Sources

OpenStreetMap / Overpass, Geofabrik (OpenStreetMap regional `.osm.pbf` extracts), Mapterhorn (© Mapterhorn, free public terrain tiles, no public SLA/rate-limit terms, AWS fallback), traffic authority camera snapshots (TfL London / WSDOT Washington State / Singapore LTA / Netherlands RWS / Taiwan Highway Bureau THB / New Zealand NZTA / Oregon ODOT / Michigan MiDrive / Hong Kong Transport Department / California Caltrans / Australia Live Traffic NSW / Ontario 511 / British Columbia DriveBC / Calgary Open Data, 14 sources total), OpenSky Network (including OAuth2 airport flights), NOAA/NWS Aviation Weather Center (AWC, keyless: global METAR/TAF observations, active SIGMETs and global weather station reference table; SIGMET original issuance authority belongs to respective FIR meteorological authorities), UNECE UN/LOCODE (global trade/transport location code table, keyless), EUROCONTROL AIU (European airport daily traffic public CSV, keyless; IFR and total are not same caliber), Eurostat (European statistical office: official JSON-stat statistics for aviation passenger/freight, port cargo throughput, keyless, not real-time), UNCTADstat (liner/port connectivity index LSCI/PLSCI, quarterly, 2023 Q1=100 baseline, keyless), EIA Open Data (three domains: power operations, oil/gas/coal fuels, international energy statistics; free key required; **primary energy total uses MTOE only, does not mix TJ/QBTU variants in same series**), Our World in Data global energy dataset (CC BY 4.0, 1900–2024 country energy and power structure, local dataset), World Bank energy indicators (renewable electricity share etc.), NASA POWER (renewable resources at arbitrary point, keyless, **2001–2020 climatology, not current measured**), Global Solar Atlas / Solargis (keyless, **model-estimated values**), WRI Global Power Plant Database (~35k power plants by country/capacity/fuel/coordinates, CC BY 4.0, local dataset, **capacity data as of 2000–2019, not real-time**), Open-Meteo (including marine, air-quality, GloFAS flood, elevation; main source for point live/forecast/history), MET Norway / Yr (Locationforecast 2.0 + Sunrise 3.0, CC BY 4.0 / NLOD, keyless and commercially allowed; numerical model current-time values, not station measurements, best accuracy in Nordic region; identifying User-Agent, coordinates truncated to 4 decimals and respects `Expires` cache; multi-source live validation and zero-config fallback, also provides official Sun/Moon events for analysis panel: moonrise/moonset/azimuth/transit altitude/moon phase angle), OpenWeatherMap (weather overlay tiles + One Call 3.0 multi-source live validation and failure fallback + official weather warning alerts, separate subscription required), QWeather (multi-source live validation and failure fallback + real-time weather warning v1, requires dedicated API Host + credential, JWT recommended for warning interface; direct connection in mainland China), NASA GIBS (including Black Marble night lights), NASA FIRMS, NOAA CO-OPS, NOAA NDBC (buoy/fixed station in-situ observations, keyless), Argo global ocean profile floats (via EMODnet Physics ERDDAP, keyless, subsurface temperature/salinity profiles, not real-time vessel positions), GBIF Global Biodiversity (species occurrence record aggregation library, keyless, CC BY/CC0; sampling bias exists, does not represent complete distribution), OBIS Ocean Biodiversity Information System (marine occurrence records, keyless; WoRMS scientific name backend; marine sampling bias extreme, more records ≠ more species), iNaturalist citizen science observations (keyless; quality_grade is community consensus grade not official authoritative identification; threatened species coordinates are officially obscured public version), WoRMS World Register of Marine Species (keyless; covers marine taxa only, authoritative accepted/synonym status registration), bio overview stats (GBIF/OBIS/iNaturalist global counts and taxon distribution aggregation, keyless; **record counts reflect sampling effort and data contribution, not species total or true biodiversity**, three library calibers not comparable), GADM global administrative divisions (country/province/city/county boundary GeoJSON, keyless; third-party compilation does not constitute official territorial claim), WorldPop (global 100m high-resolution population **raster** catalog, keyless; provides download links only not value retrieval, model estimate), GHSL Global Human Settlement Layer (Copernicus, download-type data, see “Data Sources & Coverage” page), US Census (US state/county official census, free key), UCDP (Uppsala Conflict Data Program GED, local dataset, keyless), USGS NWIS (US real-time stage/discharge/water temperature, keyless, US only), OpenAQ (global in-situ air quality station aggregation, requires free OPENAQ_API_KEY; coverage varies by reporting, no station found ≠ air meets standard, different pollutant values cannot be converted to AQI across pollutants), OpenCage (forward/reverse geocoding, requires free OPENCAGE_API_KEY; third-party data from OSM contributors etc., does not constitute official territorial claim), UNDP HDR Human Development Index (HDI/IHDI composite index time series, keyless, local dataset; **HDI is a health/education/living standard composite index, not a civil rights/freedom/governance score**), RainViewer, USGS, GDELT, SWPC, DeepStateMap, OpenInfraMap, Natural Earth, dejurin/simplified-timezone-boundaries (timezone boundaries), VATSIM vatspy-data-project (airspace boundaries), Tianditu (National Geomatics Center of China, official boundary annotations), Marine Regions (VLIZ, maritime boundaries EEZ), Macrostrat (geology), PortWatch (IMF), OVapi, Digitraffic / Fintraffic (trains/road TMS + Finland maritime AIS live ship positions, keyless), TomTom (road traffic flow tiles/incident search), Transitland (global bus/metro GTFS aggregation), adsbdb, NVD, blockstream.info, Blockscout, OpenSanctions / OFAC, OONI, abuse.ch, IODA, AWS Terrain Tiles, PROJ data CDN (EGM96 geoid undulation grid, 3D elevation datum conversion), CesiumJS built-in Natural Earth II global imagery (3D polar fallback), Esri Canvas Dark/Light Gray and World Street Map (3D basemaps), Esri Wayback, mledoze/countries, Radio-Browser, iptv-org, Free-TV/IPTV, KiwiSDR, Shoutcast, LiveATC, VATSIM, AISStream, Nominatim, OpenCage, GeoNames, ACLED, ReliefWeb (UN OCHA), WHO, U.S. Treasury FiscalData, World Bank, UN Comtrade, FRED, EIA, CityBikes, CelesTrak / The Space Devs (space), Element 84 Earth Search (Sentinel-2 scene catalog), INPE Brazil Data Cube STAC (CBERS-4A/WPM scene catalog), Vantor Open Data Program (formerly Maxar Open Data, disaster event imagery catalog), OSRM (road network routing for evacuation simulation and route planning, project-osrm.org public demo server), Mapillary (crowdsourced street imagery, CC BY-SA 4.0), Project PLATEAU / Ministry of Land, Infrastructure, Transport and Tourism (Japan 3D city model 3D Tiles), OSM2World (OSM-generated 3D tiles, covering Central Europe), 3D Model Repository / 3dmr.eu (FOSSGIS-operated OSM community crowdsourced 3D models), Ministry of National Defense, R.O.C. daily reports (air.mnd.gov.tw, collated and aligned by Median Monitor, Taiwan ADIZ military activity), NASA GIBS geostationary satellite products (GOES-R ABI / Himawari-9 AHI, geostationary satellite cloud), Blitzortung.org (volunteer lightning detection network real-time push, non-commercial use only, relative activity not absolute lightning count), NASA CCMC DONKI (space weather event catalog and WSA-ENLIL forecasts, preliminary research product), NASA OMNIWeb OMNI2 (near-Earth hourly solar wind, density, Bz and Kp), NASA PDS Geosciences Node (GRAIL GRGM1200A Moon and MRO JGMRO_120F Mars gravity field spherical harmonic coefficients, public domain), NOAA SWPC (real-time solar wind, planetary Kp, GOES X-ray, space weather scales and D-RAP formula), milsymbol (military symbol rendering library, MIT), CARTO / ESRI / MapTiler / Bing basemaps, etc. In disaster simulation modules, nuclear strike/earthquake/flood/tsunami/wildfire/storm are computed from publicly published effect scaling laws, all external data sources are enhancements not prerequisites; evacuation simulation additionally depends on OSRM road routing and Overpass evacuation destination search. Each data source follows its own license, please confirm before use.

---

## FAQ

- **Weather forecast / administrative divisions occasionally fail to load**: Mostly caused by local network proxy (e.g. fake-IP / Clash/Surge rules) failing to route domains like `api.open-meteo.com`, `raw.githubusercontent.com` correctly, unrelated to code. Backend has tried to use jsDelivr mirrors and added retries; if still abnormal, check proxy split rules.
- **Broadcast radio load failure**: Radio-Browser hosts occasionally unavailable, backend races requests to de2/de1 mirrors, total wait budget 8 seconds; all failures return explicit error, does not cache failures as empty list. Panel distinguishes load failure from true no result, supports retry. For local development use `http://localhost:5173`; if frontend configured to connect directly to `http://localhost:8000`, using `127.0.0.1:5173` will not match default CORS allowed origins.
- **ATC position click no sound**: VATSIM positions are voice network (AFV), no audio stream by itself; on click it tries to match LiveATC audio for that airport, LiveATC mainly covers US and major airports, others only provide frequency and ATIS text.
- **Database-related errors**: When PostGIS/Redis are not started, backend degrades gracefully, core map functions not affected.
- **Buildings floating / terrain melting in 3D Cesium**: Former is elevation datum mismatch (building ellipsoid height vs terrain altitude), now unified with EGM96; latter judged as AWS terrain z13 noise, source data capped at Mapterhorn z12. If still abnormal please report specific location. Requires “3D terrain” to be on. Cesium does not render when browser window is obscured (rAF paused), switch back to foreground.
- **Cannot see starfield/atmosphere in 3D globe**: Confirm atmosphere glow and starfield switches are on in sidebar “Appearance → 3D visual effects”; starfield is visible only in globe projection and requires sky area outside globe in view (zoom out). Terminator is in “Layers → Environment & Sky → Terminator”. “Google Earth mode” automatically turns on full set combination.

---

## License

Copyright (C) 2026 pwu2775-dev

Project code is licensed under the GNU General Public License v3.0 (see [`LICENSE`](LICENSE)): you are free to use, modify and redistribute; when distributing modified versions or binaries (including installers) you must provide complete source code under the same license. This program comes with no warranty. The license covers only code written by this project; third-party components, photos, models, star catalogs, textures and videos included in the repository retain their own licenses, listed item by item in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md). Data sources and basemap services accessed at runtime follow their own terms (some are non-commercial only); please confirm item by item before deploying in commercial scenarios.
