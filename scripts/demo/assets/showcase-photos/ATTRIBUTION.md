# Demo Showcase Photos & Frames Attribution

All files in this directory are copied into `frontend/dist-demo/showcase/` by `scripts/demo/build-demo.mjs` for the online demo (`VITE_DEMO=1`).

## External Photographs (Wikimedia Commons / NASA Public Domain)

Each external image below was verified via the Wikimedia Commons MediaWiki API (`commons.wikimedia.org/w/api.php`, `prop=imageinfo&iiprop=url|size|extmetadata`).

| File | Title | Author | License | Source URL |
|---|---|---|---|---|
| `photo-iss-aurora.webp` | City lights of central Asia and an aurora crowning Earth's horizon (`iss071e695419`, Sept 16, 2024) | NASA Johnson Space Center | Public domain (NASA) | https://commons.wikimedia.org/wiki/File:Iss071e695419_(Sept_16,_2024)_---_The_city_lights_of_central_Asia_and_an_aurora_crowning_Earth%27s_horizon_are_pictured_in_this_photograph_from_the_International_Space_Station_as_it_orbited_264_miles_above_western_Kazak.jpg |
| `photo-cyclone-iss.webp` | Hurricane Isabel from ISS | Mike Trenchard, Earth Sciences & Image Analysis Laboratory, NASA Johnson Space Center | Public domain (NASA) | https://commons.wikimedia.org/wiki/File:Hurricane_Isabel_from_ISS.jpg |
| `photo-landsat-ice.webp` | A Delta Oasis in Southeastern Kazakhstan | NASA Earth Observatory images by Joshua Stevens, using Landsat data from the U.S. Geological Survey | Public domain (NASA / USGS) | https://commons.wikimedia.org/wiki/File:A_Delta_Oasis_in_Southeastern_Kazakhstan.jpg |

## Project Demo Video Frames (GGIP, GPL-3.0)

Extracted from the textless 16:9 v2 master (`docs/release/demo-video/work/v2/master_16x9.mp4`, see `docs/release/demo-video/SHOTLIST.md`):

- `frame-live-map.webp`: Western Europe live 2D/globe map (ADS-B aircraft, AIS vessels, RainViewer precipitation radar, hillshade).
- `frame-tokyo-3d.webp`: Cesium 3D globe with Tokyo PLATEAU 3D buildings.
- `frame-ai-agent.webp`: Built-in AI assistant querying weather/news tools and focusing the map on Los Angeles.
- `frame-tsunami.webp`: Tsunami propagation simulation off Tohoku, Japan (Mw 8.5).
