"""시·도, 시·군·구, 읍·면·동의 이름과 위치. 행정구역이 개편되면 이 파일의 표를 고친다."""

import math
import re
from collections import defaultdict
from dataclasses import dataclass
from typing import NamedTuple

import geopandas as gpd
import pandas as pd
import shapely

from tools.sources import Sources

from .positions import Position, round_position

# 줄인 이름은 site/static/js/domain/korean.js 의 shortenRegion 과 같아야 한다.
SHORT_PROVINCES = {
    "서울특별시": "서울",
    "부산광역시": "부산",
    "대구광역시": "대구",
    "인천광역시": "인천",
    "대전광역시": "대전",
    "울산광역시": "울산",
    "세종특별자치시": "세종",
    "경기도": "경기",
    "강원특별자치도": "강원",
    "충청북도": "충북",
    "충청남도": "충남",
    "전북특별자치도": "전북",
    "전남광주통합특별시": "전남광주",
    "경상북도": "경북",
    "경상남도": "경남",
    "제주특별자치도": "제주",
}

# 전체를 하나의 지명으로 검색하는 시·도. 나머지는 넓어서 시·군·구를 고르게 한다.
SEARCHABLE_PROVINCES = ("서울", "부산", "대구", "인천", "대전", "울산", "세종", "제주")

# 전남과 통합되면서 시 전체의 이름이 없어진 옛 광주광역시.
# site/static/js/domain/gwangju.js 와 같아야 한다.
GWANGJU_NAME = "전남광주 광주"
GWANGJU_DISTRICTS = (
    "전남광주 동구",
    "전남광주 서구",
    "전남광주 남구",
    "전남광주 북구",
    "전남광주 광산구",
)

# 거리와 넓이를 미터로 재는 한국 표준 좌표계
KOREA_CRS = "EPSG:5179"
METERS_PER_KM = 1000


class Region(NamedTuple):
    """행정구역 하나. 전체 이름은 시·도부터 적고, 넓이의 단위는 ㎡ 다."""

    full_name: str
    label_position: Position
    area: float

    @property
    def name(self) -> str:
        """'경기 수원시 장안구' → '장안구'"""
        return self.full_name.split()[-1]

    @property
    def parent(self) -> str:
        """'서울 마포구 연남동' → '서울 마포구'"""
        return find_parent(self.full_name)


@dataclass(frozen=True)
class Regions:
    """전국의 행정구역."""

    provinces: list[Region]
    districts: list[Region]
    towns: list[Region]


def read_regions(sources: Sources) -> Regions:
    """시·도, 시·군·구, 읍·면·동을 모두 읽는다."""
    return Regions(
        provinces=to_regions(sources.read_boundaries("sido")),
        districts=to_regions(sources.read_boundaries("sgg")),
        towns=to_regions(sources.read_boundaries("emd")),
    )


def to_regions(boundaries: gpd.GeoDataFrame) -> list[Region]:
    """경계에서 이름, 지도 글자의 위치, 넓이를 구한다."""
    return [
        Region(full_name, find_label_position(shape), area)
        for full_name, shape, area in zip(
            name_regions(boundaries),
            boundaries.geometry,
            boundaries.to_crs(KOREA_CRS).area,
            strict=True,
        )
    ]


def name_regions(boundaries: pd.DataFrame) -> pd.Series:
    """전체 이름. '서울', '경기 수원시 장안구', '서울 마포구 연남동'

    경계 자료에는 상위 행정구역의 이름이 함께 들어 있다.
    """
    names = boundaries["sidonm"].map(shorten_province)
    if "sggnm" in boundaries:
        names = names + " " + boundaries["sggnm"].map(separate_ward)
    if "emdnm" in boundaries:
        names = names + " " + boundaries["emdnm"]
    return names


def shorten_province(province: str) -> str:
    """'경기도' → '경기'. 표에 없는 시·도는 개편된 것이므로 멈추고 알린다."""
    if province not in SHORT_PROVINCES:
        raise ValueError(
            f"SHORT_PROVINCES 에 없는 시·도: {province}. "
            "tools/README.md 의 행정구역 개편 절차를 따르세요."
        )
    return SHORT_PROVINCES[province]


def separate_ward(district: str) -> str:
    """일반구를 띄어 쓴다. '수원시장안구' → '수원시 장안구'"""
    return re.sub("^(.+?시)(.+구)$", r"\1 \2", district)


def find_parent(full_name: str) -> str:
    """한 단계 위 행정구역의 전체 이름."""
    return full_name.rpartition(" ")[0]


def find_label_position(shape: shapely.Geometry) -> Position:
    """가장 넓은 땅의 무게중심. 땅 밖이면 땅 안의 한 점을 쓴다."""
    mainland = max(shapely.get_parts(shape), key=shapely.area)
    center = mainland.centroid
    point = center if mainland.contains(center) else mainland.representative_point()
    return round_position(point.x, point.y)


def assign_regions(points: pd.DataFrame, towns: gpd.GeoDataFrame) -> pd.DataFrame:
    """지점이 있는 읍·면·동(town)과 시·군·구(district)를 붙인다. 국외 지점은 빠진다."""
    names = name_regions(towns)
    areas = towns[["geometry"]].assign(town=names, district=names.map(find_parent))
    geometry = gpd.points_from_xy(points["x"], points["y"], crs=towns.crs)
    located = gpd.sjoin(
        gpd.GeoDataFrame(points, geometry=geometry), areas, predicate="within"
    )
    return pd.DataFrame(located.drop(columns=["geometry", "index_right"]))


def group_districts(districts: list[Region]) -> dict[str, list[Region]]:
    """하나로 합쳐 검색할 시·군·구. '서울', '경기 수원시', '전남광주 광주'"""
    groups = defaultdict(list)
    for district in districts:
        province, city, *wards = district.full_name.split()
        if province in SEARCHABLE_PROVINCES:
            groups[province].append(district)
        elif wards:
            groups[f"{province} {city}"].append(district)
    by_name = {district.full_name: district for district in districts}
    return {**groups, GWANGJU_NAME: [by_name[name] for name in GWANGJU_DISTRICTS]}


def to_radius_km(area: float) -> float:
    """넓이(㎡)가 같은 원의 반지름."""
    return round(math.sqrt(area / math.pi) / METERS_PER_KM, 1)
