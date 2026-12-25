"""지도 글자를 만든다.

행정구역은 labels.json 에 모두 넣고, 수가 많은 역과 마을은 상세 타일 묶음에 나눠 넣는다.
"""

import math
from collections import defaultdict
from enum import IntEnum

import pandas as pd

from tools.sources import Sources

from .points import read_divisions, read_stations
from .positions import Position, round_position
from .regions import Region, Regions

# 읍·면은 행정구역의 글자가 이미 있고, 통·반은 지도에 적기에 너무 작다.
VILLAGE_CATEGORIES = ("village", "hamlet", "microhood")
# '국립5.18민주묘지 참배광장'처럼 긴 이름은 다른 글자를 가린다.
MAX_VILLAGE_NAME_LENGTH = 8

# 상세 타일 묶음 하나는 줌 8의 타일 하나를 덮는다.
BUNDLE_ZOOM = 8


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


def collect_near_labels(sources: Sources) -> dict[str, list[list]]:
    """상세 타일 묶음의 이름('218_99')마다 역과 마을의 [이름, 경도, 위도, 종류]."""
    stations = read_stations(sources)
    villages = select_villages(read_divisions(sources))
    bundles = defaultdict(list)
    for points, kind in ((stations, LabelKind.STATION), (villages, LabelKind.VILLAGE)):
        for point in points.itertuples():
            position = round_position(point.x, point.y)
            bundles[find_bundle(position)].append([point.name, *position, kind])
    return dict(bundles)


def select_villages(divisions: pd.DataFrame) -> pd.DataFrame:
    """지도에 이름을 적을 마을."""
    is_village = divisions["category"].isin(VILLAGE_CATEGORIES)
    is_short = divisions["name"].str.len() <= MAX_VILLAGE_NAME_LENGTH
    return divisions[is_village & is_short].drop_duplicates(["district", "name"])


def find_bundle(position: Position) -> str:
    """위치를 덮는 상세 타일 묶음의 이름."""
    longitude, latitude = position
    mercator_y = (1 - math.asinh(math.tan(math.radians(latitude))) / math.pi) / 2
    tile_count = 2**BUNDLE_ZOOM
    column = int((longitude + 180) / 360 * tile_count)
    return f"{column}_{int(mercator_y * tile_count)}"
