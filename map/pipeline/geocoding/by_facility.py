"""시설·상호와 관할 청사로 위치를 찾는다."""

import re
from dataclasses import dataclass

from .location import Level, Location
from .names import NAME_END, may_be_facility
from .place import Place
from .points import Points
from .reference import Reference

# 읍면동이 적혀 있으면 그 경계에서 이만큼 안에 있는 시설만 쓴다
TOWN_MARGIN_KM = 1.0
SAME_FACILITY_LIMIT_KM = 0.7
FACILITY_RADIUS_KM = 0.2

FACILITY_END = re.compile(NAME_END)
MAX_JOINED_WORDS = 4
# 이보다 짧은 말은 앞부분이 같은 다른 시설이 많다
MIN_PREFIX_LENGTH = 5

# '안산시청(대부도)'처럼 괄호 안에 다른 장소가 있으면 청사는 발견 위치가 아니다
WRITTEN_OFFICE = re.compile(rf"(?:^|[\s(가-힣])(?P<kind>[시군구])청(?!\(){NAME_END}")
SAME_OFFICE_LIMIT_KM = 1.0
OFFICE_RADIUS_KM = 0.3


@dataclass(frozen=True)
class NameCandidate:
    """문구에서 이어진 낱말을 붙여 만든 시설 이름 후보."""

    text: str
    words: list[str]
    # 마지막 낱말을 끝까지 썼는지. '목련아파트앞'에서 '목련아파트'만 쓰면 거짓이다
    is_whole: bool


def locate_by_facility(reference: Reference, place: Place) -> Location | None:
    """시설·상호. 이름이 같은 시설이 여러 곳에 흩어져 있으면 쓰지 않는다."""
    for candidate in name_candidates(place.words):
        facilities = find_facilities(reference, place, candidate)
        if facilities is None:
            continue
        is_near = reference.are_near(facilities, place.towns, TOWN_MARGIN_KM)
        position = facilities.select(is_near).center(SAME_FACILITY_LIMIT_KM)
        if position:
            return Location(
                position, Level.FACILITY, FACILITY_RADIUS_KM, candidate.text
            )
    return None


def name_candidates(words: list[str]) -> list[NameCandidate]:
    """긴 후보부터. '목련 아파트앞' → 목련아파트앞, 목련아파트, 아파트앞, 아파트, 목련"""
    candidates: dict[str, NameCandidate] = {}
    for start in range(len(words)):
        for end in range(start + 1, min(len(words), start + MAX_JOINED_WORDS) + 1):
            for candidate in cut_last_word(words[start:end]):
                candidates.setdefault(candidate.text, candidate)
    return sorted(
        candidates.values(),
        key=lambda candidate: len(candidate.text),
        reverse=True,
    )


def cut_last_word(words: list[str]) -> list[NameCandidate]:
    """낱말을 붙인 이름과, 마지막 낱말에서 '앞', '입구' 같은 말을 뗀 이름."""
    *front_words, last_word = words
    front = "".join(front_words)
    return [
        NameCandidate(front + last_word[:length], words, length == len(last_word))
        for length in range(len(last_word), 0, -1)
        if FACILITY_END.match(last_word, length)
    ]


def find_facilities(
    reference: Reference, place: Place, candidate: NameCandidate
) -> Points | None:
    """이름이 같은 시설. 없으면 '황전 휴게소'로 시작하는 '황전휴게소식당'도 찾는다."""
    if not is_facility_name(reference, place, candidate):
        return None
    facilities = reference.facilities.find(place.districts, candidate.text)
    if facilities is None and may_be_shortened(reference, place, candidate):
        return reference.facilities.find_prefix(place.districts, candidate.text)
    return facilities


def is_facility_name(
    reference: Reference, place: Place, candidate: NameCandidate
) -> bool:
    """지역 이름과 구별되는 시설 이름인지."""
    if candidate.text == place.town_name or not may_be_facility(candidate.text):
        return False
    # 관할 청사는 locate_by_office 에서 앞뒤의 말까지 보고 찾는다
    if candidate.text.removesuffix("청") in place.own_names:
        return False
    if reference.is_region(place.districts, candidate.text):
        return False
    return not all(is_region_word(reference, place, word) for word in candidate.words)


def may_be_shortened(
    reference: Reference, place: Place, candidate: NameCandidate
) -> bool:
    """낱말을 둘 이상 이은 긴 이름만 줄여 쓴 이름으로 본다. '김해시 동부'는 아니다."""
    return (
        candidate.is_whole
        and len(candidate.words) > 1
        and len(candidate.text) >= MIN_PREFIX_LENGTH
        and place.own_names.isdisjoint(candidate.words)
        and not is_region_word(reference, place, candidate.words[-1])
    )


def is_region_word(reference: Reference, place: Place, word: str) -> bool:
    """관할 시·도, 시군구나 그 안의 지명인지."""
    return word in place.own_names or reference.is_region(place.districts, word)


def locate_by_office(reference: Reference, place: Place) -> Location | None:
    """'시청에서 인수', '중구 구청 당직실'처럼 이름을 줄여 적은 관할 시·군·구청."""
    for match in WRITTEN_OFFICE.finditer(place.written):
        for name in office_names(reference, place, match["kind"]):
            offices = reference.facilities.find(place.districts, name)
            position = offices and offices.center(SAME_OFFICE_LIMIT_KM)
            if position:
                return Location(position, Level.FACILITY, OFFICE_RADIUS_KM, name)
    return None


def office_names(reference: Reference, place: Place, kind: str) -> list[str]:
    """관할 청사의 이름. kind 가 '시'면 안양시청, '구'면 동안구청"""
    districts = [reference.districts[code] for code in place.districts]
    names = [*place.organization[1:], *(district.city for district in districts)]
    if len(districts) == 1:
        names.append(districts[0].ward)
    return [f"{name}청" for name in dict.fromkeys(names) if name.endswith(kind)]
