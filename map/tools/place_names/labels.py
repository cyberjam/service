"""지도 글자를 만든다.

행정구역은 labels.json 에 모두 넣고, 수가 많은 역과 마을은 base_map_tiles 가 상세 타일의
묶음에 나눠 넣는다.
"""

from enum import IntEnum

import pandas as pd

from tools.sources import Sources

from .points import read_divisions, read_stations
from .positions import round_position
from .regions import Region, Regions

# 읍·면은 행정구역의 글자가 이미 있고, 통·반은 지도에 적기에 너무 작다.
VILLAGE_CATEGORIES = ("village", "hamlet", "microhood")
# '국립5.18민주묘지 참배광장'처럼 긴 이름은 다른 글자를 가린다.
MAX_VILLAGE_NAME_LENGTH = 8


class LabelKind(IntEnum):
    """글자의 종류. site/static/js/map/placeNameLayer.js 의 KINDS 와 순서가 같다."""

    PROVINCE = 0
    DISTRICT = 1
    TOWN = 2
    STATION = 3
    VILLAGE = 4


def make_region_labels(regions: Regions) -> list[list]:
    """행정구역의 [이름, 경도, 위도, 종류]. 읍·면·동은 관할 시·군·구의 순번을 덧붙인다."""
    district_indexes = {
        district.full_name: index for index, district in enumerate(regions.districts)
    }
    return [
        *(to_label(province, LabelKind.PROVINCE) for province in regions.provinces),
        *(to_label(district, LabelKind.DISTRICT) for district in regions.districts),
        *(
            [*to_label(town, LabelKind.TOWN), district_indexes[town.parent]]
            for town in regions.towns
        ),
    ]


def to_label(region: Region, kind: LabelKind) -> list:
    """행정구역 하나의 글자."""
    return [region.name, *region.label_position, kind]


def make_near_labels(sources: Sources) -> list[list]:
    """역과 마을의 [이름, 경도, 위도, 종류]."""
    villages = select_villages(read_divisions(sources))
    return [
        *label_points(read_stations(sources), LabelKind.STATION),
        *label_points(villages, LabelKind.VILLAGE),
    ]


def select_villages(divisions: pd.DataFrame) -> pd.DataFrame:
    """지도에 이름을 적을 마을."""
    is_village = divisions["category"].isin(VILLAGE_CATEGORIES)
    is_short = divisions["name"].str.len() <= MAX_VILLAGE_NAME_LENGTH
    return divisions[is_village & is_short].drop_duplicates(["district", "name"])


def label_points(points: pd.DataFrame, kind: LabelKind) -> list[list]:
    """지점마다 글자 하나."""
    return [
        [point.name, *round_position(point.x, point.y), kind]
        for point in points.itertuples()
    ]
