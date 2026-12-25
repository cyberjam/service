"""발견 장소 문구에서 관할 시군구와 읍면동을 읽는다."""

import re
from dataclasses import dataclass
from functools import cached_property

from .jurisdiction import find_districts
from .names import MAX_NAME_LENGTH, MIN_NAME_LENGTH, NAME_END, normalize
from .reference import Reference
from .regions import District

WORD_BREAK = re.compile(r"[\s,()/·]+")
# '학교리 12'는 마을이고 '학교리길 12'는 도로다
LEADING_VILLAGE = re.compile("([가-힣]{2,4}리)(?![가-힣]*길)")
TOWN_NAME = re.compile("(?P<stem>[가-힣]{2,})[읍면동]")

SCHOOL_KINDS = {"초": "초등학교", "중": "중학교", "고": "고등학교"}
SHORT_SCHOOL_NAME = re.compile(
    rf"(?<![가-힣])(?P<name>[가-힣]{{2,6}})(?P<kind>[초중고]){NAME_END}"
)


@dataclass(frozen=True)
class Place:
    """공고 한 건의 발견 장소."""

    # 보호소가 적은 문구. 줄여 쓴 학교 이름만 풀어 썼다
    written: str
    # 앞에 적힌 시·도와 시군구 이름, 공백과 기호를 뺀 문구
    text: str
    # 관할 기관 이름(orgNm)의 낱말
    organization: list[str]
    districts: list[int]
    # 관할 시·도와 시군구를 부르는 이름. '안양'처럼 줄인 이름도 있다
    own_names: frozenset[str]
    # 문구에 적힌 읍면동. '정자동'은 정자1동과 정자2동처럼 코드가 여러 개다
    town_name: str
    towns: list[int]

    @cached_property
    def words(self) -> list[str]:
        """문구의 낱말."""
        return [word for word in map(normalize, WORD_BREAK.split(self.written)) if word]

    @cached_property
    def phrases(self) -> list[str]:
        """이름일 수 있는 부분 문자열. 긴 것부터, 길이가 같으면 앞에 적힌 것부터."""
        phrases = dict.fromkeys(
            self.text[start : start + length]
            for length in range(MAX_NAME_LENGTH, MIN_NAME_LENGTH - 1, -1)
            for start in range(len(self.text) - length + 1)
        )
        return [*phrases]


def read_place(reference: Reference, organization: str, written: str) -> Place | None:
    """발견 장소를 해석한다. 관할 시군구를 알 수 없으면 None."""
    # 관할 기관이 비어 있으면 발견 장소 앞에 적힌 '경기 양평군'을 쓴다
    names = organization.split() or written.split()[:2]
    districts = find_districts(reference, names, normalize(written))
    if not districts:
        return None
    province_names = reference.province_names(districts[0].province)
    local_names = names[1:] or [district.name for district in districts]
    text = strip_region_names(written, province_names, local_names)
    districts = narrow_to_wards(reference, districts, text)
    if len(districts) == 1:
        text = drop_leading_names(text, [districts[0].ward])
    town_name, towns = find_towns(reference, districts, text)
    codes = [district.code for district in districts]
    return Place(
        written=spell_out_schools(reference, codes, written),
        text=text,
        organization=names,
        districts=codes,
        own_names=province_names | collect_own_names(districts, local_names),
        town_name=town_name,
        towns=towns,
    )


def strip_region_names(
    written: str, province_names: frozenset[str], local_names: list[str]
) -> str:
    """앞에 적힌 관할 시·도와 시군구 이름, 공백과 기호를 뺀다."""
    words = [normalize(word) for word in written.split()]
    while words and words[0] in province_names:
        words.pop(0)
    text = "".join(words)
    # '경기안양시…'처럼 붙여 쓴 시·도만 뗀다. '부산역'의 부산은 역의 이름이다
    for province_name in province_names:
        if text.startswith(province_name + local_names[0]):
            text = text.removeprefix(province_name)
            break
    return drop_leading_names(text, local_names)


def drop_leading_names(text: str, names: list[str]) -> str:
    """앞에 적힌 이름을 뗀다. '강남구청'처럼 한 글자만 남으면 지역 이름이 아니다."""
    for name in names:
        if text.startswith(name) and len(text) > len(name) + 1:
            text = text.removeprefix(name)
    return text


def narrow_to_wards(
    reference: Reference, districts: list[District], text: str
) -> list[District]:
    """구가 적혀 있으면 그 구만 남긴다. 관할 밖이어도 같은 시의 구면 적힌 대로 따른다."""
    province, city = districts[0].province, districts[0].city
    written_wards = [
        district
        for district in reference.districts_in(province)
        if district.city == city != district.name and district.ward in text
    ]
    in_charge = [district for district in written_wards if district in districts]
    return in_charge or written_wards or districts


def collect_own_names(districts: list[District], names: list[str]) -> frozenset[str]:
    """관할 시군구를 부르는 이름. '안양시'는 '안양'으로도 적는다."""
    parts = {
        name
        for district in districts
        for name in (district.name, district.city, district.ward)
    }
    shortened = {name[:-1] for name in names if len(name) > 2}
    return frozenset({*names, *parts, *shortened})


def find_towns(
    reference: Reference, districts: list[District], text: str
) -> tuple[str, list[int]]:
    """적혀 있는 읍면동의 이름과 코드. 여럿이면 뒤에 적힌 것이 더 자세한 주소다."""
    towns: dict[str, list[int]] = {}
    for district in districts:
        for name, codes in reference.towns_in(district.code).items():
            towns[name] = towns.get(name, []) + codes
    written_names = [name for name in towns if len(name) > 1 and name in text]
    if written_names:
        last_name = find_last_name(written_names, text)
        return last_name, towns[last_name]
    village = LEADING_VILLAGE.match(text)
    codes = [district.code for district in districts]
    if village and reference.villages.has(codes, village[1]):
        return "", []
    return find_shortened_town(districts, towns, text)


def find_last_name(names: list[str], text: str) -> str:
    """text 에서 가장 뒤에 적힌 이름. 끝나는 자리가 같으면 긴 이름이다."""
    return max(names, key=lambda name: (text.rfind(name) + len(name), len(name)))


def find_shortened_town(
    districts: list[District], towns: dict[str, list[int]], text: str
) -> tuple[str, list[int]]:
    """'진량 신제리'처럼 읍·면·동을 빼고 이름만 앞에 적은 문구."""
    stems = {
        name: match["stem"]
        for name in towns
        if (match := TOWN_NAME.fullmatch(name))
        and text.startswith(match["stem"])
        # '고성 야산'의 고성은 고성읍이 아니라 고성군일 수 있다
        and not any(district.name.startswith(match["stem"]) for district in districts)
    }
    if not stems:
        return "", []
    longest_stem = max(stems.values(), key=len)
    names = [name for name, stem in stems.items() if stem == longest_stem]
    codes = [code for name in names for code in towns[name]]
    return names[0] if len(names) == 1 else longest_stem, codes


def spell_out_schools(reference: Reference, districts: list[int], written: str) -> str:
    """'목포고 부근' → '목포고등학교 부근'. 관할 안에 그런 학교가 있을 때만 바꾼다."""

    def spell_out(match: re.Match) -> str:
        full_name = match["name"] + SCHOOL_KINDS[match["kind"]]
        return full_name if reference.facilities.has(districts, full_name) else match[0]

    return SHORT_SCHOOL_NAME.sub(spell_out, written)
