"""Root API router that aggregates all sub-routers."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.aircraft import router as aircraft_router
from app.api.v1.local_receivers import router as local_receivers_router
from app.api.v1.api_keys import router as api_keys_router
from app.api.v1.ai_connections import router as ai_connections_router
from app.api.v1.agent_chat import router as agent_chat_router
from app.api.v1.ai_briefs import router as ai_briefs_router
from app.api.v1.desktop_settings import router as desktop_settings_router
from app.api.v1.app_update import router as app_update_router
from app.api.v1.atc import router as atc_router
from app.api.v1.broadcast import router as broadcast_router
from app.api.v1.earthquake_simulation import router as earthquake_simulation_router
from app.api.v1.economy import router as economy_router
from app.api.v1.macro import router as macro_router
from app.api.v1.macro_live import router as macro_live_router
from app.api.v1.news import router as news_router
from app.api.v1.livelihood import router as livelihood_router
from app.api.v1.production import router as production_router
from app.api.v1.production_unido import router as production_unido_router
from app.api.v1.forex import router as forex_router
from app.api.v1.forex_intraday import router as forex_intraday_router
from app.api.v1.macro_risks import router as macro_risks_router
from app.api.v1.macro_organizations import router as macro_organizations_router
from app.api.v1.evacuation_simulation import router as evacuation_simulation_router
from app.api.v1.flood_simulation import router as flood_simulation_router
from app.api.v1.hfradio import router as hf_router
from app.api.v1.humanitarian import router as humanitarian_router
from app.api.v1.map import router as map_router
from app.api.v1.models3d import router as models3d_router
from app.api.v1.mcp_admin import router as mcp_admin_router
from app.api.v1.mcp_catalog import router as mcp_catalog_router
from app.api.v1.mcp_focus import router as mcp_focus_router
from app.api.v1.osint import router as osint_router
from app.api.v1.places import router as places_router
from app.api.v1.photos import router as photos_router
from app.api.v1.power import router as power_router
from app.api.v1.recon import router as recon_router
from app.api.v1.routes_net import router as routes_net_router
from app.api.v1.ships import router as ships_router
from app.api.v1.simulation import router as simulation_router
from app.api.v1.space import router as space_router
from app.api.v1.status import router as status_router
from app.api.v1.storm_simulation import router as storm_simulation_router
from app.api.v1.transport import router as transport_router
from app.api.v1.tsunami_simulation import router as tsunami_simulation_router
from app.api.v1.climate import router as climate_router
from app.api.v1.localdata import router as localdata_router
from app.api.v1.typhoon_history import router as typhoon_history_router
from app.api.v1.accidents import router as accidents_router
from app.api.v1.aviation import router as aviation_router
from app.api.v1.eurocontrol import router as eurocontrol_router
from app.api.v1.locode import router as locode_router
from app.api.v1.ocean import router as ocean_router
from app.api.v1.eurostat import router as eurostat_router
from app.api.v1.unctad import router as unctad_router
from app.api.v1.argo import router as argo_router
from app.api.v1.gbif import router as gbif_router
from app.api.v1.obis import router as obis_router
from app.api.v1.inat import router as inat_router
from app.api.v1.worms import router as worms_router
from app.api.v1.bio import router as bio_router
from app.api.v1.nwis import router as nwis_router
from app.api.v1.gadm import router as gadm_router
from app.api.v1.worldpop import router as worldpop_router
from app.api.v1.census import router as census_router
from app.api.v1.ucdp import router as ucdp_router
from app.api.v1.openaq import router as openaq_router
from app.api.v1.opencage import router as opencage_router
from app.api.v1.geonames import router as geonames_router
from app.api.v1.hdi import router as hdi_router
from app.api.v1.taiwan_adiz import router as taiwan_adiz_router
from app.api.v1.geosat import router as geosat_router
from app.api.v1.lightning import router as lightning_router
from app.api.v1.heliosphere import router as heliosphere_router
from app.api.v1.astrodynamics import router as astrodynamics_router
from app.api.v1.gravity import router as gravity_router
from app.api.v1.small_bodies import router as small_bodies_router
from app.api.v1.rainpath import router as rainpath_router
from app.api.v1.urban_thermal import router as urban_thermal_router
from app.api.v1.weather_history import router as weather_history_router
from app.api.v1.weather_sounding import router as weather_sounding_router
from app.api.v1.weather import router as weather_router
from app.api.v1.weather_sources import router as weather_sources_router
from app.api.v1.weather_astronomy import router as weather_astronomy_router
from app.api.v1.wildfire_simulation import router as wildfire_simulation_router
from app.api.v1.utility_simulation import router as utility_simulation_router
from app.api.v1.asteroid_simulation import router as asteroid_simulation_router

api_v1_router = APIRouter(prefix="/api/v1")

api_v1_router.include_router(aircraft_router)
api_v1_router.include_router(local_receivers_router)
api_v1_router.include_router(desktop_settings_router)
api_v1_router.include_router(app_update_router)
api_v1_router.include_router(atc_router)
api_v1_router.include_router(broadcast_router)
api_v1_router.include_router(hf_router)
api_v1_router.include_router(humanitarian_router)
api_v1_router.include_router(economy_router)
api_v1_router.include_router(macro_router)
api_v1_router.include_router(macro_live_router)
api_v1_router.include_router(news_router)
api_v1_router.include_router(livelihood_router)
api_v1_router.include_router(production_router)
api_v1_router.include_router(production_unido_router)
api_v1_router.include_router(forex_router)
api_v1_router.include_router(forex_intraday_router)
api_v1_router.include_router(macro_risks_router)
api_v1_router.include_router(macro_organizations_router)
api_v1_router.include_router(weather_router)
api_v1_router.include_router(weather_sources_router)
api_v1_router.include_router(weather_astronomy_router)
api_v1_router.include_router(map_router)
api_v1_router.include_router(models3d_router)
api_v1_router.include_router(mcp_admin_router)
api_v1_router.include_router(mcp_catalog_router)
api_v1_router.include_router(mcp_focus_router)
api_v1_router.include_router(places_router)
api_v1_router.include_router(photos_router)
api_v1_router.include_router(power_router)
api_v1_router.include_router(ships_router)
api_v1_router.include_router(routes_net_router)
api_v1_router.include_router(osint_router)
api_v1_router.include_router(space_router)
api_v1_router.include_router(transport_router)
api_v1_router.include_router(recon_router)
api_v1_router.include_router(simulation_router)
api_v1_router.include_router(earthquake_simulation_router)
api_v1_router.include_router(flood_simulation_router)
api_v1_router.include_router(tsunami_simulation_router)
api_v1_router.include_router(wildfire_simulation_router)
api_v1_router.include_router(storm_simulation_router)
api_v1_router.include_router(evacuation_simulation_router)
api_v1_router.include_router(utility_simulation_router)
api_v1_router.include_router(asteroid_simulation_router)
api_v1_router.include_router(urban_thermal_router)
api_v1_router.include_router(climate_router)
api_v1_router.include_router(localdata_router)
api_v1_router.include_router(typhoon_history_router)
api_v1_router.include_router(taiwan_adiz_router)
api_v1_router.include_router(accidents_router)
api_v1_router.include_router(aviation_router)
api_v1_router.include_router(eurocontrol_router)
api_v1_router.include_router(locode_router)
api_v1_router.include_router(ocean_router)
api_v1_router.include_router(eurostat_router)
api_v1_router.include_router(unctad_router)
api_v1_router.include_router(argo_router)
api_v1_router.include_router(gbif_router)
api_v1_router.include_router(obis_router)
api_v1_router.include_router(inat_router)
api_v1_router.include_router(worms_router)
api_v1_router.include_router(bio_router)
api_v1_router.include_router(nwis_router)
api_v1_router.include_router(gadm_router)
api_v1_router.include_router(worldpop_router)
api_v1_router.include_router(census_router)
api_v1_router.include_router(ucdp_router)
api_v1_router.include_router(openaq_router)
api_v1_router.include_router(opencage_router)
api_v1_router.include_router(geonames_router)
api_v1_router.include_router(hdi_router)
api_v1_router.include_router(rainpath_router)
api_v1_router.include_router(geosat_router)
api_v1_router.include_router(lightning_router)
api_v1_router.include_router(heliosphere_router)
api_v1_router.include_router(astrodynamics_router)
api_v1_router.include_router(gravity_router)
api_v1_router.include_router(small_bodies_router)
api_v1_router.include_router(weather_history_router)
api_v1_router.include_router(weather_sounding_router)
api_v1_router.include_router(status_router)
api_v1_router.include_router(api_keys_router)
api_v1_router.include_router(ai_connections_router)
api_v1_router.include_router(agent_chat_router)
api_v1_router.include_router(ai_briefs_router)
