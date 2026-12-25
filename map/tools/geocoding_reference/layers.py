"""이름 있는 지점을 종류별로 읽고, 지점마다 읍면동을 배정한다."""

import geopandas as gpd
import numpy as np
import pandas as pd
import shapely

from pipeline.geocoding.names import normalize
from pipeline.geocoding.reference import TOWNS_PER_DISTRICT
from tools.areas import join_areas
from tools.sources import (
    DIVISIONS,
    INFRASTRUCTURE,
    LAND_USES,
    PLACES,
    ROADS,
    OvertureLayer,
    Sources,
)

LAYERS = (DIVISIONS, ROADS, PLACES, INFRASTRUCTURE, LAND_USES)
# 경도와 위도 1도를 모두 98km로 어림해 도로의 길이를 잰다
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
    """자료의 이름 → 읍면동(town)과 시군구(district)를 배정한 지점."""
    return {
        layer.name: assign_regions(read_points(sources, layer), towns)
        for layer in LAYERS
    }


def read_points(sources: Sources, layer: OvertureLayer) -> pd.DataFrame:
    """이름과 위치(x, y). 도로는 구간의 중간 지점을 쓴다."""
    points = sources.read_layer(layer)
    if layer is ROADS:
        points = replace_line_with_middle(points)
    return points.assign(name=normalize_names(points["name"]))


def normalize_names(names: pd.Series) -> pd.Series:
    """발견 장소에서 찾을 때와 같은 방법으로 바꾼 이름."""
    # 같은 이름이 많아 한 번씩만 바꾼다
    return names.map({name: normalize(name) for name in names.unique()})


def assign_regions(points: pd.DataFrame, towns: gpd.GeoDataFrame) -> pd.DataFrame:
    """지점이 있는 읍면동과 시군구의 코드를 붙인다. 국외 지점은 빠진다."""
    areas = towns[["code", "geometry"]].rename(columns={"code": "town"})
    located = join_areas(points, areas).reset_index(drop=True)
    return located.assign(district=located["town"] // TOWNS_PER_DISTRICT)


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
