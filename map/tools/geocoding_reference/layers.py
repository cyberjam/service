"""이름 있는 지점을 종류별로 읽고, 지점마다 읍면동을 배정한다."""

import geopandas as gpd
import numpy as np
import pandas as pd
import shapely

from pipeline.geocoding.names import normalize
from pipeline.geocoding.reference import TOWNS_PER_DISTRICT
from tools.sources import CENTER, DIVISIONS, HAS_HANGUL, NAME, Layer, Sources

LAYERS = (
    DIVISIONS,
    Layer(
        "roads",
        "theme=transportation/type=segment",
        f"{NAME}, ST_AsWKB(geometry) AS line",
        f"subtype = 'road' AND {HAS_HANGUL}"
        " AND regexp_matches(names.primary, '(로|길|거리|고개|터널)$')",
    ),
    # 점은 bbox 의 모서리가 곧 좌표다
    Layer(
        "places",
        "theme=places/type=place",
        f"{NAME}, basic_category AS category, addresses[1].freeform AS address,"
        " bbox.xmin AS x, bbox.ymin AS y",
        "confidence > 0.25 AND coalesce(addresses[1].country, 'KR') = 'KR'",
    ),
    Layer(
        "infrastructure",
        "theme=base/type=infrastructure",
        f"{NAME}, class AS category, {CENTER}",
        f"{HAS_HANGUL} AND class NOT IN ('traffic_signals', 'bicycle_rental',"
        " 'toll_booth', 'motorway_junction', 'stop_position')",
    ),
    Layer(
        "land_uses",
        "theme=base/type=land_use",
        f"{NAME}, class AS category, {CENTER}",
        HAS_HANGUL,
    ),
)
METERS_PER_DEGREE = 98_000

# 읍면동 코드는 10자리지만 끝의 두 자리는 모두 00이다
CODE_LENGTH = 8


def read_regions(sources: Sources, level: str) -> gpd.GeoDataFrame:
    """행정구역의 코드, 이름, 시·도, 넓이와 경계. level 은 읍면동(emd)이나 시군구(sgg)다."""
    regions = sources.read_boundaries(level).rename(
        columns={f"{level}cd": "code", f"{level}nm": "name", "sidonm": "province"}
    )
    regions["code"] = regions["code"].str[:CODE_LENGTH].astype(int)
    return regions[["code", "name", "province", "area", "geometry"]]


def read_layers(sources: Sources, towns: gpd.GeoDataFrame) -> dict[str, pd.DataFrame]:
    """자료의 종류 → 읍면동(town)과 시군구(district)를 배정한 지점."""
    return {
        layer.name: assign_regions(sources.read_layer(layer), towns) for layer in LAYERS
    }


def assign_regions(points: pd.DataFrame, towns: gpd.GeoDataFrame) -> pd.DataFrame:
    """지점이 있는 읍면동과 시군구의 코드를 붙인다. 국외 지점은 빠진다."""
    if "line" in points:
        points = replace_line_with_middle(points)
    # 발견 장소에서 찾을 때와 같은 방법으로 이름을 바꾼다. 같은 이름이 많아 한 번씩만 한다
    normalized = {name: normalize(name) for name in points["name"].unique()}
    geometry = gpd.points_from_xy(points["x"], points["y"], crs=towns.crs)
    located = gpd.sjoin(
        gpd.GeoDataFrame(points, geometry=geometry),
        towns[["code", "geometry"]].rename(columns={"code": "town"}),
        predicate="within",
    )
    located["name"] = located["name"].map(normalized)
    located["district"] = located["town"] // TOWNS_PER_DISTRICT
    columns = [*points.columns, "town", "district"]
    return pd.DataFrame(located[columns]).reset_index(drop=True)


def replace_line_with_middle(roads: pd.DataFrame) -> pd.DataFrame:
    """도로 구간의 선을 중간 지점과 길이(m)로 바꾼다."""
    lines = shapely.from_wkb(roads["line"].map(bytes).to_numpy())
    middles = shapely.line_interpolate_point(lines, 0.5, normalized=True)
    lengths = np.round(shapely.length(lines) * METERS_PER_DEGREE)
    return roads.drop(columns="line").assign(
        x=shapely.get_x(middles),
        y=shapely.get_y(middles),
        length=np.maximum(lengths, 1),
    )
