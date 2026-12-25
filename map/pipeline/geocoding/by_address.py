"""도로명주소와 지번으로 위치를 찾는다."""

import re
from dataclasses import dataclass

import numpy as np

from .location import Level, Location
from .place import Place
from .points import Points, distance_km
from .reference import Reference

# 읍면동이 적혀 있으면 그 경계에서 이만큼 안에 있는 후보만 쓴다. 이름이 같은 다른 도로를 거른다
TOWN_MARGIN_KM = 2.5

# 자릿수가 너무 많은 번호가 배열의 정수 범위를 넘지 않게 한다
MAX_NUMBER = 10**8
# 건물번호는 도로를 따라 약 10m마다 1씩 커진다. 굽은 길을 감안해 여유를 둔다
KM_PER_BUILDING_NUMBER = 0.012
SAME_BUILDING_LIMIT_KM = 0.6

MIN_ROAD_RADIUS_KM = 0.15
ROAD_RADIUS_RATIO = 0.6
# 가운데에서 양 끝까지 이보다 긴 도로는 중간 지점이 의미가 없다
MAX_ROAD_REACH_KM = 6
ROAD_BUILDINGS_LIMIT_KM = 1.5
ROAD_BUILDINGS_RADIUS_KM = 1.0

LOT = re.compile(r"(?P<name>[가-힣]+\d*[동리가])산?(?P<number>\d+)")
SAME_LOT_LIMIT_KM = 0.8
LOT_RADIUS_KM = 0.3


@dataclass(frozen=True)
class NumberRule:
    """도로 이름 뒤의 번호를 읽는 방법과, 자료에 없는 번호일 때 허용할 차이."""

    pattern: re.Pattern
    max_gap: int
    radius_km: float
    note: str = ""


NUMBER_RULES = (
    NumberRule(re.compile(r"(\d+)(?!\d|번?[가-하]?길)"), max_gap=25, radius_km=0.1),
    # 자료에 없는 '○○로12번길'은 ○○로 12번지에서 갈라지는 길로 본다
    NumberRule(
        re.compile(r"(\d+)번[가-하]?길"), max_gap=40, radius_km=0.35, note=" 갈림길"
    ),
)


def locate_by_road(reference: Reference, place: Place) -> Location | None:
    """도로명과 건물번호. 문구에 든 가장 긴 도로 이름만 본다."""
    for name in place.phrases:
        if name[-1] in "로길" and is_road(reference, place, name):
            building = locate_building(reference, place, name)
            return building or locate_road(reference, place, name)
    return None


def is_road(reference: Reference, place: Place, name: str) -> bool:
    """관할 안에 있는 도로의 이름인지."""
    tables = (reference.roads, reference.addresses)
    return any(table.has(place.districts, name) for table in tables)


def locate_building(reference: Reference, place: Place, road: str) -> Location | None:
    """번호가 가장 가까운 건물."""
    addresses = reference.addresses.find(place.districts, road)
    number_and_rule = read_building_number(place.text.partition(road)[2])
    if addresses is None or number_and_rule is None:
        return None
    number, rule = number_and_rule
    gaps = np.abs(addresses["number"] - number)
    nearest = int(np.argmin(gaps))
    position, gap = addresses.position(nearest), int(gaps[nearest])
    if gap > rule.max_gap or not reference.is_near(
        position, place.towns, TOWN_MARGIN_KM
    ):
        return None
    found_number = addresses["number"][nearest]
    same_building = addresses.select(addresses["number"] == found_number)
    return Location(
        same_building.center(SAME_BUILDING_LIMIT_KM) or position,
        Level.ADDRESS,
        rule.radius_km + gap * KM_PER_BUILDING_NUMBER,
        f"{road} {found_number}{rule.note}",
    )


def read_building_number(text_after_road: str) -> tuple[int, NumberRule] | None:
    """도로 이름 바로 뒤의 번호와, 그 번호에 맞는 규칙."""
    for rule in NUMBER_RULES:
        if match := rule.pattern.match(text_after_road):
            return min(int(match[1]), MAX_NUMBER), rule
    return None


def locate_road(reference: Reference, place: Place, road: str) -> Location | None:
    """건물번호로 찾지 못하면 도로의 중간."""
    segments = find_segments(reference, place, road)
    if segments:
        return middle_of_road(segments, road)
    # 도로선 자료가 없는 도로는 그 도로에 있는 건물들의 가운데로 본다
    addresses = reference.addresses.find(place.districts, road)
    position = addresses and addresses.center(ROAD_BUILDINGS_LIMIT_KM)
    if position and reference.is_near(position, place.towns, TOWN_MARGIN_KM):
        return Location(position, Level.ROAD, ROAD_BUILDINGS_RADIUS_KM, road)
    return None


def find_segments(reference: Reference, place: Place, road: str) -> Points | None:
    """도로의 구간들. 읍면동이 적혀 있으면 그 안의 구간, 없으면 근처의 구간만 쓴다."""
    segments = reference.roads.find(place.districts, road)
    if segments is None or not place.towns:
        return segments
    in_towns = segments.select(np.isin(segments["town"], place.towns))
    if in_towns:
        return in_towns
    is_near = reference.are_near(segments, place.towns, TOWN_MARGIN_KM)
    return segments.select(is_near)


def middle_of_road(segments: Points, road: str) -> Location | None:
    """길이로 가중한 무게중심에서 가장 가까운 구간."""
    balance_point = (
        float(np.average(segments.x, weights=segments["length"])),
        float(np.average(segments.y, weights=segments["length"])),
    )
    middle = int(np.argmin(distance_km(segments.x, segments.y, balance_point)))
    position = segments.position(middle)
    reach_km = float(distance_km(segments.x, segments.y, position).max())
    if reach_km > MAX_ROAD_REACH_KM:
        return None
    radius_km = max(MIN_ROAD_RADIUS_KM, reach_km * ROAD_RADIUS_RATIO)
    return Location(position, Level.ROAD, radius_km, road)


def locate_by_lot(reference: Reference, place: Place) -> Location | None:
    """동·리와 지번."""
    for match in LOT.finditer(place.text):
        written_name = match["name"]
        # '덕산읍두촌리 123'처럼 앞에 붙은 말을 한 글자씩 떼어 가며 찾는다
        for start in range(len(written_name) - 1):
            location = find_lot(
                reference, place, (written_name[start:], match["number"])
            )
            if location:
                return location
    return None


def find_lot(
    reference: Reference, place: Place, lot: tuple[str, str]
) -> Location | None:
    """(동·리, 지번)이 같은 지점의 가운데."""
    name, number = lot
    lots = reference.lots.find(place.districts, name)
    if lots is None:
        return None
    is_same_number = lots["number"] == min(int(number), MAX_NUMBER)
    position = lots.select(is_same_number).center(SAME_LOT_LIMIT_KM)
    if position and reference.is_near(position, place.towns, TOWN_MARGIN_KM):
        return Location(position, Level.LOT, LOT_RADIUS_KM, f"{name} {number}")
    return None
