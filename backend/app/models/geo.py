"""Geographic entity database models: POIs, boundaries, infrastructure."""

from __future__ import annotations

from datetime import datetime

from geoalchemy2 import Geometry
from sqlalchemy import BigInteger, DateTime, Integer, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class POI(Base):
    """Points of Interest (restaurants, landmarks, services, etc.)."""

    __tablename__ = "pois"
    __table_args__ = {"schema": "ggip"}

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(256), nullable=False)
    location = mapped_column(Geometry("POINT", srid=4326, spatial_index=True))
    category: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    subcategory: Mapped[str | None] = mapped_column(String(64), nullable=True)
    tags: Mapped[dict | None] = mapped_column(JSONB, default={})
    source: Mapped[str | None] = mapped_column(String(64), nullable=True)
    osm_id: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    imported_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class AdminBoundary(Base):
    """Administrative boundaries (countries, states, cities)."""

    __tablename__ = "admin_boundaries"
    __table_args__ = {"schema": "ggip"}

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(256), nullable=False)
    admin_level: Mapped[int | None] = mapped_column(Integer, nullable=True)
    boundary = mapped_column(
        Geometry("MULTIPOLYGON", srid=4326, spatial_index=True)
    )
    iso_code: Mapped[str | None] = mapped_column(String(2), nullable=True)
    source: Mapped[str | None] = mapped_column(String(64), nullable=True)
    imported_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Infrastructure(Base):
    """Infrastructure facilities: ports, airports, power plants, etc."""

    __tablename__ = "infrastructure"
    __table_args__ = {"schema": "ggip"}

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(256), nullable=False)
    location = mapped_column(Geometry("POINT", srid=4326, spatial_index=True))
    facility_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    subtype: Mapped[str | None] = mapped_column(String(64), nullable=True)
    tags: Mapped[dict | None] = mapped_column(JSONB, default={})
    source: Mapped[str | None] = mapped_column(String(64), nullable=True)
    osm_id: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    imported_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
