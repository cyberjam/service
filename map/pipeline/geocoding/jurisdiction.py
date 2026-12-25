"""관할 기관 이름(orgNm)으로 시군구를 찾는다.

행정구역이 개편되면 기준 데이터를 새로 만들 때까지 공고에 처음 보는 이름이 나온다.
그때는 다른 시·도의 같은 이름이나 발견 장소에 적힌 지명으로 찾는다.
"""

from .names import MIN_NAME_LENGTH
from .reference import Reference
from .regions import District

# 시군구 이름이 없어도 위치를 정할 만큼 시군구가 적은 시·도(세종 1곳, 제주 2곳)
FEW_DISTRICTS = 2


def find_districts(reference: Reference, names: list[str], text: str) -> list[District]:
    """관할 시군구. 일반구가 있는 시는 구를 모두 돌려준다. 알 수 없으면 빈 목록이다.

    names 는 관할 기관 이름의 낱말, text 는 공백과 기호를 뺀 발견 장소다.
    """
    if not names:
        return []
    in_province = reference.districts_in(names[0])
    if in_province and len(names) == 1:
        return find_in_province(reference, in_province, text)
    local_names = names[1:] or names
    matched = match_names(in_province, local_names)
    if not matched:
        # 군위군처럼 시·도를 옮긴 시군구
        matched = match_names([*reference.districts.values()], local_names)
    if is_single_city(matched):
        return matched
    return pick_by_place_names(reference, in_province or matched, text)


def find_in_province(
    reference: Reference, districts: list[District], text: str
) -> list[District]:
    """관할이 시·도로만 적힌 공고. 발견 장소에 적힌 시군구로 좁힌다."""
    by_name = [district for district in districts if district.name in text]
    by_city = [district for district in districts if district.city in text]
    if by_name or by_city:
        return by_name or by_city
    if len(districts) <= FEW_DISTRICTS:
        return districts
    return pick_by_place_names(reference, districts, text)


def match_names(districts: list[District], names: list[str]) -> list[District]:
    """이름이 맞는 시군구. [수원시] → 네 구, [수원시, 장안구] → 장안구"""
    full_name = "".join(names)
    exact = [district for district in districts if district.name == full_name]
    if exact:
        return exact
    city, *wards = names
    in_city = [district for district in districts if district.city == city]
    if in_city:
        return select_joint_wards(in_city, wards) or in_city
    by_ward = [district for district in districts if district.ward == city]
    promoted = [district for district in districts if is_promoted(district, city)]
    return by_ward or promoted


def select_joint_wards(districts: list[District], wards: list[str]) -> list[District]:
    """여러 구를 함께 관할하는 기관. '창원시 의창성산구' → 의창구, 성산구"""
    return [
        district
        for district in districts
        if any(ward_stem(district) in ward for ward in wards)
    ]


def is_promoted(district: District, former_name: str) -> bool:
    """군이 시나 구로 바뀐 곳인지. 여주군 → 여주시, 청원군 → 청원구"""
    stem = former_name[:-1]
    return len(stem) > 1 and stem in (district.city[:-1], district.ward[:-1])


def ward_stem(district: District) -> str:
    """마산회원구 → 회원. 관할이 '마산합포회원구'처럼 적히면 앞부분이 생략된다."""
    return district.ward.removesuffix("구")[-2:]


def is_single_city(districts: list[District]) -> bool:
    """모두 한 시군구이거나 한 시의 구인지. '중구'처럼 여러 시에 있는 이름을 거른다."""
    return len({(district.province, district.city) for district in districts}) == 1


def pick_by_place_names(
    reference: Reference, districts: list[District], text: str
) -> list[District]:
    """발견 장소에 적힌 읍면동이나 동·리가 있는 시군구. 하나로 정해지지 않으면 빈 목록."""
    lengths = [longest_place_name(reference, district, text) for district in districts]
    longest = max(lengths, default=0)
    if longest < MIN_NAME_LENGTH or lengths.count(longest) > 1:
        return []
    return [districts[lengths.index(longest)]]


def longest_place_name(reference: Reference, district: District, text: str) -> int:
    """시군구의 지명 가운데 text 에 적힌 가장 긴 이름의 길이."""
    towns = reference.towns_in(district.code)
    villages = reference.villages.names_in(district.code)
    return max((len(name) for name in [*towns, *villages] if name in text), default=0)
