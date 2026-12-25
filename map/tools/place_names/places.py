"""실종 위치 검색에 쓰는 지명 사전을 만든다."""

from enum import StrEnum
from typing import NamedTuple

import pandas as pd

from tools.sources import Sources

from .points import read_divisions, read_stations
from .positions import Position, round_position
from .regions import Region, Regions, group_districts, to_radius_km
from .shops import Shops, read_shops

# 주소에 쓰는 동·가·리만 검색한다. '○○마을', '○○광장'은 뺀다.
VILLAGE_NAME = "[동가리]$"


class PlaceType(StrEnum):
    """지명의 유형. site/static/js/domain/placeEntry.js 의 TYPE_BY_CODE 와 같다."""

    DISTRICT = "g"
    TOWN = "e"
    AREA = "d"
    STATION = "s"


class Place(NamedTuple):
    """검색할 수 있는 지명 하나."""

    full_name: str
    position: Position
    type: PlaceType
    radius_km: float = 0


def make_places(sources: Sources, regions: Regions) -> list[list]:
    """지명마다 [이름, 경도, 위도, 유형, 반경(km), 번화한 정도]."""
    shops, divisions = read_shops(sources), read_divisions(sources)
    single_districts = {
        district.full_name: [district] for district in regions.districts
    }
    places = [
        *locate_districts(single_districts, shops),
        *locate_towns(regions.towns, shops, find_town_centers(divisions)),
        *list_villages(divisions, regions.towns),
        *to_places(read_stations(sources), PlaceType.STATION),
        *locate_districts(group_districts(regions.districts), shops),
    ]
    return [
        [full_name, *position, place_type, radius_km, shops.busyness_at(position)]
        for full_name, position, place_type, radius_km in places
    ]


def locate_districts(groups: dict[str, list[Region]], shops: Shops) -> list[Place]:
    """시·군·구 하나나 여럿을 합친 곳. 상호가 모인 위치를 쓴다."""
    return [
        Place(
            full_name,
            shops.center_of_districts([district.full_name for district in districts]),
            PlaceType.DISTRICT,
            to_radius_km(sum(district.area for district in districts)),
        )
        for full_name, districts in groups.items()
    ]


def locate_towns(
    towns: list[Region], shops: Shops, town_centers: dict[str, Position]
) -> list[Place]:
    """읍·면·동. 상호가 적으면 이름이 같은 지점을, 그것도 없으면 지도 글자의 위치를 쓴다."""
    return [
        Place(
            town.full_name,
            shops.center_of_town(town.full_name)
            or town_centers.get(town.full_name, town.label_position),
            PlaceType.TOWN,
            to_radius_km(town.area),
        )
        for town in towns
    ]


def find_town_centers(divisions: pd.DataFrame) -> dict[str, Position]:
    """읍·면·동마다 그 안에 있고 이름도 같은 지점의 위치."""
    is_center = join_names(divisions) == divisions["town"]
    return {
        center.town: round_position(center.x, center.y)
        for center in divisions[is_center].itertuples()
    }


def list_villages(divisions: pd.DataFrame, towns: list[Region]) -> list[Place]:
    """법정동과 마을. locate_towns 가 이미 넣은 읍·면·동은 뺀다."""
    town_names = [town.full_name for town in towns]
    is_village = (
        divisions["name"].str.contains(VILLAGE_NAME)
        & (divisions["category"] != "town")
        & ~join_names(divisions).isin(town_names)
    )
    return to_places(divisions[is_village], PlaceType.AREA)


def to_places(points: pd.DataFrame, place_type: PlaceType) -> list[Place]:
    """지점을 지명으로 바꾼다. 한 시·군·구에 이름이 같은 곳이 여럿이면 앞의 것을 쓴다."""
    named_points = points.assign(full_name=join_names(points))
    return [
        Place(point.full_name, round_position(point.x, point.y), place_type)
        for point in named_points.drop_duplicates("full_name").itertuples()
    ]


def join_names(points: pd.DataFrame) -> pd.Series:
    """시·군·구를 붙인 이름. '서울 마포구 연남동'"""
    return points["district"] + " " + points["name"]
