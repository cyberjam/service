"""리·마을, 읍면동, 시군구의 이름으로 위치를 찾는다."""

import math
import re
from collections.abc import Iterable

import numpy as np

from .location import Level, Location
from .place import Place
from .points import Points, Position
from .reference import UNKNOWN_TOWN, Reference

# 읍면동을 모르는 지명은 문구에 적힌 읍면동의 경계에서 이만큼 안에 있을 때만 쓴다
TOWN_MARGIN_KM = 0.5
SAME_VILLAGE_LIMIT_KM = 1.5
VILLAGE_RADIUS_KM = 1.0
GUESSED_VILLAGE_RADIUS_KM = 1.5
VILLAGE_NAME = re.compile(r"(?P<stem>\D{2,})[동리]")


def locate_by_village(reference: Reference, place: Place) -> Location | None:
    """리·마을·법정동."""
    for name in [*place.phrases, *two_letter_villages(place.text)]:
        # 읍·면은 마을보다 넓어 locate_by_town 에서 넓이에 맞는 반경으로 찾는다
        if name == place.town_name or name[-1] in "읍면":
            continue
        villages = find_villages(reference, place, name)
        position = villages and villages.center(SAME_VILLAGE_LIMIT_KM)
        if position:
            return Location(position, Level.VILLAGE, VILLAGE_RADIUS_KM, name)
    return None


def two_letter_villages(text: str) -> list[str]:
    """'우동', '연리'처럼 두 글자로 된 동·리의 후보."""
    pairs = {text[start : start + 2] for start in range(len(text) - 1)}
    return sorted(pair for pair in pairs if pair[-1] in "동리")


def find_villages(reference: Reference, place: Place, name: str) -> Points | None:
    """이름이 같은 지명. 읍면동이 적혀 있으면 그 안에 있는 것만 쓴다."""
    villages = reference.villages.find(place.districts, name)
    if villages is None or not place.towns:
        return villages
    is_inside = np.isin(villages["town"], place.towns)
    is_unknown = villages["town"] == UNKNOWN_TOWN
    is_near = reference.are_near(villages, place.towns, TOWN_MARGIN_KM)
    return villages.select(is_inside | (is_unknown & is_near))


def locate_by_town(reference: Reference, place: Place) -> Location | None:
    """읍면동의 중심."""
    if not place.towns:
        return None
    towns = [reference.towns[code] for code in place.towns]
    areas = [town.area for town in towns]
    x, y = np.average([town.position for town in towns], axis=0, weights=areas)
    position = find_town_center(reference, place) or (float(x), float(y))
    return Location(position, Level.TOWN, equivalent_radius_km(areas), place.town_name)


def find_town_center(reference: Reference, place: Place) -> Position | None:
    """읍면동과 이름이 같은 마을. 넓은 읍·면은 도형의 중심이 산속일 때가 많다."""
    villages = reference.villages.find(place.districts, place.town_name)
    if villages is None:
        return None
    is_inside = np.isin(villages["town"], place.towns)
    return villages.select(is_inside).center(SAME_VILLAGE_LIMIT_KM)


def locate_by_village_stem(reference: Reference, place: Place) -> Location | None:
    """'충효파출소' → 충효동. 앞부분이 맞는 동·리가 하나뿐일 때만 쓴다."""
    names = {
        name
        for code in place.districts
        for name in reference.villages.names_in(code)
        if is_stem_written(name, place.words)
        # '포항 소방서'의 포항은 포항동이 아니라 포항시다
        and not reference.districts[code].name.startswith(name[:-1])
    }
    if len(names) != 1:
        return None
    [name] = names
    villages = reference.villages.find(place.districts, name)
    position = villages.center(SAME_VILLAGE_LIMIT_KM)
    if position is None:
        return None
    return Location(position, Level.VILLAGE, GUESSED_VILLAGE_RADIUS_KM, name)


def is_stem_written(village_name: str, words: list[str]) -> bool:
    """동·리를 뗀 이름으로 시작하는 낱말이 있는지."""
    match = VILLAGE_NAME.fullmatch(village_name)
    return bool(match) and any(word.startswith(match["stem"]) for word in words)


def locate_by_district(reference: Reference, place: Place) -> Location:
    """시군구의 중심. 다른 방법으로 찾지 못한 공고는 모두 여기에 온다."""
    districts = [reference.districts[code] for code in place.districts]
    label = districts[0].ward if len(districts) == 1 else place.organization[-1]
    radius_km = equivalent_radius_km(district.area for district in districts)
    position = reference.center_of(place.districts)
    return Location(position, Level.DISTRICT, radius_km, label)


def equivalent_radius_km(areas: Iterable[float]) -> float:
    """넓이(㎡)가 같은 원의 반지름."""
    return math.sqrt(sum(areas) / math.pi) / 1000
