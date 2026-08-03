"""Seed major world ports and airports into the infrastructure table."""

import asyncio
import logging

from geoalchemy2.shape import from_shape
from shapely.geometry import Point
from sqlalchemy import text

from app.core.database import async_session_factory
from app.models.geo import Infrastructure

logger = logging.getLogger(__name__)

# Major world airports (name, type, lon, lat)
AIRPORTS = [
    ("Hartsfield-Jackson Atlanta Intl", "airport", -84.4281, 33.6367),
    ("Beijing Capital Intl", "airport", 116.5846, 40.0799),
    ("Dubai Intl", "airport", 55.3644, 25.2528),
    ("Los Angeles Intl", "airport", -118.4085, 33.9416),
    ("Tokyo Haneda", "airport", 139.7798, 35.5494),
    ("Chicago O'Hare Intl", "airport", -87.9048, 41.9742),
    ("London Heathrow", "airport", -0.4543, 51.4700),
    ("Hong Kong Intl", "airport", 113.9145, 22.3080),
    ("Shanghai Pudong Intl", "airport", 121.8053, 31.1443),
    ("Paris Charles de Gaulle", "airport", 2.5479, 49.0097),
    ("Dallas/Fort Worth Intl", "airport", -97.0381, 32.8968),
    ("Amsterdam Schiphol", "airport", 4.7639, 52.3081),
    ("Frankfurt", "airport", 8.5708, 50.0333),
    ("Singapore Changi", "airport", 103.9946, 1.3502),
    ("Guangzhou Baiyun Intl", "airport", 113.2988, 23.3924),
    ("Denver Intl", "airport", -104.6730, 39.8617),
    ("Istanbul", "airport", 28.7510, 41.2615),
    ("New York JFK", "airport", -73.7781, 40.6413),
    ("Kuala Lumpur Intl", "airport", 101.7099, 2.7456),
    ("Madrid Barajas", "airport", -3.5626, 40.4719),
    ("Bangkok Suvarnabhumi", "airport", 100.7472, 13.6900),
    ("Miami Intl", "airport", -80.2901, 25.7959),
    ("Sydney Kingsford Smith", "airport", 151.1772, -33.9399),
    ("Toronto Pearson Intl", "airport", -79.6306, 43.6777),
    ("Moscow Sheremetyevo", "airport", 37.4146, 55.9726),
    ("Mexico City Intl", "airport", -99.0721, 19.4363),
    ("Seoul Incheon Intl", "airport", 126.4409, 37.4602),
    ("Mumbai Chhatrapati Shivaji", "airport", 72.8697, 19.0896),
    ("São Paulo Guarulhos", "airport", -46.4730, -23.4356),
    ("San Francisco Intl", "airport", -122.3748, 37.6189),
]

# Major world seaports (name, type, lon, lat)
PORTS = [
    ("Port of Shanghai", "port", 121.5064, 31.3517),
    ("Port of Singapore", "port", 103.8519, 1.2903),
    ("Port of Ningbo-Zhoushan", "port", 121.8638, 29.9527),
    ("Port of Shenzhen", "port", 113.9959, 22.5385),
    ("Port of Guangzhou", "port", 113.5427, 23.0878),
    ("Port of Busan", "port", 129.0403, 35.0794),
    ("Port of Hong Kong", "port", 114.1694, 22.3193),
    ("Port of Qingdao", "port", 120.3141, 36.0655),
    ("Port of Tianjin", "port", 117.7496, 39.0073),
    ("Port of Rotterdam", "port", 4.4792, 51.9093),
    ("Port of Antwerp", "port", 4.4028, 51.2602),
    ("Port of Hamburg", "port", 9.9624, 53.5281),
    ("Port of Los Angeles", "port", -118.2728, 33.7298),
    ("Port of Long Beach", "port", -118.1896, 33.7587),
    ("Port of New York/New Jersey", "port", -74.0734, 40.6631),
    ("Port of Dubai (Jebel Ali)", "port", 55.0116, 24.9879),
    ("Port Klang", "port", 101.4023, 2.9999),
    ("Port of Tanjung Pelepas", "port", 103.5479, 1.3663),
    ("Port of Kaohsiung", "port", 120.3014, 22.5570),
    ("Port of Yokohama", "port", 139.6544, 35.4451),
    ("Port of Tokyo", "port", 139.7918, 35.6095),
    ("Port of Nagoya", "port", 136.8634, 35.0509),
    ("Port of Santos", "port", -46.3133, -23.9541),
    ("Port of Vancouver", "port", -123.1164, 49.2820),
    ("Port of Houston", "port", -95.2576, 29.7186),
    ("Port of Savannah", "port", -81.1001, 32.0773),
    ("Port of Marseille", "port", 5.3605, 43.3443),
    ("Port of Valencia", "port", -0.3214, 39.4404),
    ("Port of Piraeus", "port", 23.6330, 37.9428),
    ("Port of Colombo", "port", 79.8451, 6.9481),
]


async def seed_infrastructure():
    """Insert airports and ports into infrastructure table."""
    async with async_session_factory() as session:
        # Clear existing seed data
        await session.execute(
            text("DELETE FROM ggip.infrastructure WHERE source = 'seed'")
        )
        await session.commit()

        count = 0
        for name, ftype, lon, lat in AIRPORTS:
            point = from_shape(Point(lon, lat), srid=4326)
            session.add(Infrastructure(
                name=name,
                location=point,
                facility_type=ftype,
                subtype="international",
                source="seed",
            ))
            count += 1

        for name, ftype, lon, lat in PORTS:
            point = from_shape(Point(lon, lat), srid=4326)
            session.add(Infrastructure(
                name=name,
                location=point,
                facility_type=ftype,
                subtype="major",
                source="seed",
            ))
            count += 1

        await session.commit()
        logger.info("Seeded %d infrastructure facilities", count)
        return count


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    print(asyncio.run(seed_infrastructure()), "facilities inserted")
