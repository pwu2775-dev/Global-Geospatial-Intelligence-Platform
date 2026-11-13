"""Application configuration loaded from environment variables."""

from __future__ import annotations

from pathlib import Path

from pydantic_settings import BaseSettings

# Project-root .env (backend/app/config.py → parents[2] == project root).
# The backend process runs from backend/, so a bare ".env" would miss the
# shared root .env where the API keys live.
_ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    """GGIP application settings."""

    # Environment
    environment: str = "development"
    debug: bool = True
    log_level: str = "INFO"

    # PostgreSQL
    postgres_host: str = "localhost"
    postgres_port: int = 5432
    postgres_db: str = "ggip"
    postgres_user: str = "ggip_user"
    postgres_password: str = "ggip_secret"

    # Database URLs
    database_url: str = (
        "postgresql+asyncpg://ggip_user:ggip_secret@localhost:5432/ggip"
    )
    database_url_sync: str = (
        "postgresql://ggip_user:ggip_secret@localhost:5432/ggip"
    )

    # Redis
    redis_host: str = "localhost"
    redis_port: int = 9379
    redis_url: str = "redis://localhost:9379/0"

    # Celery
    celery_broker_url: str = "redis://localhost:9379/1"
    celery_result_backend: str = "redis://localhost:9379/2"

    # CORS
    cors_origins: str = "http://localhost:5173,http://localhost:3000"

    # External APIs
    opensky_username: str = ""
    opensky_password: str = ""
    # OpenSky OAuth2 client（机场到/离港航班端点；在 opensky-network.org/api
    # 免费注册 client_credentials 应用后填入，留空则该端点返回 enabled=false）
    opensky_client_id: str = ""
    opensky_client_secret: str = ""
    # GeoNames Web Services requires a registered username; user-managed credentials live in key_store.
    geonames_username: str = ""
    # 自然资源卫星遥感云服务平台登录令牌（轨道预测接口），用户在密钥页填写。
    sasclouds_token: str = ""
    openmeteo_base_url: str = "https://api.open-meteo.com/v1"
    nominatim_base_url: str = "https://nominatim.openstreetmap.org"
    nominatim_user_agent: str = "GGIP/1.0"

    # --- Optional API keys (free tiers; fill in .env to enable real data) ---
    # OpenWeatherMap: weather map raster tiles + current weather (1000 calls/day free)
    openweather_api_key: str = ""
    # 和风天气 QWeather：专属 API Host（控制台「设置」）+ API Key / EdDSA JWT。
    # 留空 Host 时回退公共 devapi.qweather.com（官方 2026 年起逐步停服）。
    qweather_api_host: str = ""
    qweather_api_key: str = ""
    # MapTiler: satellite / terrain / street basemaps (100k tiles/month free)
    maptiler_api_key: str = ""
    # AISStream.io: real-time ship AIS via WebSocket (free with key)
    aisstream_api_key: str = ""
    # Shoutcast Radio Directory API key (optional; enables Shoutcast radio source)
    shoutcast_api_key: str = ""
    # ACLED armed-conflict events (free registration; OAuth2 password grant)
    acled_username: str = ""
    acled_password: str = ""
    # ReliefWeb (UN OCHA) v2 requires an approved appname (free request)
    reliefweb_appname: str = ""
    # FRED macro indicators (free key) / EIA energy prices (free key)
    twelvedata_api_key: str = ""
    fred_api_key: str = ""
    eia_api_key: str = ""
    # Bing Maps Aerial imagery (free Basic key; tiles proxied server-side —
    # MapLibre has no native quadkey tile-URL scheme, so a backend translator is required)
    bing_maps_api_key: str = ""
    # TomTom Traffic API：拥堵瓦片经 /map/tile/traffic-flow/{z}/{x}/{y}.pbf 代理，
    # 事故检索经 /map/traffic-incidents 代理；免费申请：developer.tomtom.com
    tomtom_api_key: str = ""
    # Transitland 全球公交/地铁 GTFS 聚合；免费申请：transit.land/documentation/rest-api
    transitland_api_key: str = ""
    # Mapillary 街景覆盖：token 设计为可在浏览器端直接暴露（同 MapTiler 模式），
    # 实际运行时由前端 VITE_MAPILLARY_API_KEY 直接使用；此项仅供后端探针与
    # "密钥"面板集中测试/查看，不影响前端构建时变量。免费申请：
    # mapillary.com/dashboard/developers
    mapillary_api_key: str = ""
    # NVD CVE 检索（免密钥 5 次/30s；免费申请 key 后带 header 调用并解除限流）
    nvd_api_key: str = ""
    # NASA FIRMS 活动火点（VIIRS NRT；免费申请 map key：firms.modaps.eosdis.nasa.gov/api/map_key/）
    firms_map_key: str = ""
    # 天地图"全球境界"官方边界注记瓦片（国家基础地理信息中心；免费申请 key：
    # console.tianditu.gov.cn，域名白名单留空即可本地调试）
    tianditu_api_key: str = ""
    # RECON 工具 SSRF 防护：默认拒绝私有/保留地址目标；仅排查自有资产时显式放开
    recon_allow_private: bool = False
    # Ingestion intervals (seconds)
    opensky_ingest_interval: int = 10
    openmeteo_ingest_interval: int = 900  # 15 minutes

    model_config = {
        "env_file": str(_ROOT_ENV),
        "env_file_encoding": "utf-8",
        "extra": "ignore",
    }

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse CORS origins string into a list."""
        return [origin.strip() for origin in self.cors_origins.split(",")]


settings = Settings()
