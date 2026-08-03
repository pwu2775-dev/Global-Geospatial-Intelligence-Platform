"""Aircraft (ADS-B) database models."""

from __future__ import annotations

from datetime import datetime

from geoalchemy2 import Geometry
from sqlalchemy import BigInteger, Boolean, DateTime, Float, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class AircraftPosition(Base):
    """Live aircraft positions from ADS-B data sources."""

    __tablename__ = "aircraft_positions"
    __table_args__ = {"schema": "ggip"}

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    icao24: Mapped[str] = mapped_column(String(6), nullable=False, index=True)
    callsign: Mapped[str | None] = mapped_column(String(16), nullable=True)
    origin_country: Mapped[str | None] = mapped_column(String(64), nullable=True)
    location = mapped_column(Geometry("POINT", srid=4326, spatial_index=True))
    altitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    velocity: Mapped[float | None] = mapped_column(Float, nullable=True)
    heading: Mapped[float | None] = mapped_column(Float, nullable=True)
    vertical_rate: Mapped[float | None] = mapped_column(Float, nullable=True)
    on_ground: Mapped[bool] = mapped_column(Boolean, default=False)
    squawk: Mapped[str | None] = mapped_column(String(4), nullable=True)
    spi: Mapped[bool] = mapped_column(Boolean, default=False)
    time_position: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    last_contact: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    source: Mapped[str] = mapped_column(String(32), default="opensky")
    ingested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class AircraftTrack(Base):
    """Historical aircraft trajectories as LineString geometries."""

    __tablename__ = "aircraft_tracks"
    __table_args__ = {"schema": "ggip"}

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    icao24: Mapped[str] = mapped_column(String(6), nullable=False, index=True)
    callsign: Mapped[str | None] = mapped_column(String(16), nullable=True)
    track = mapped_column(Geometry("LINESTRING", srid=4326, spatial_index=True))
    start_time: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    end_time: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    num_points: Mapped[int] = mapped_column(Integer, default=0)
    source: Mapped[str] = mapped_column(String(32), default="opensky")
    ingested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
