"""공공데이터 API의 공고 행을 화면이 읽는 자료(core.json, more.json)로 바꾼다."""

import re
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass

from .api_rows import NoticeRow, ShelterRow
from .geocoding.location import Location
from .public_api import Snapshot
from .screening.result import Screening
from .screening.text import has_content, one_line

COLLECTED_AT_FORMAT = "%Y-%m-%d %H:%M"

PROTECTED_STATE = "보호중"
RETURNED_STATE = "종료(반환)"
OUTCOMES = {
    RETURNED_STATE: "returned",
    "종료(입양)": "adopted",
    "종료(기증)": "donated",
    "종료(방사)": "released",
    "종료(자연사)": "died",
    "종료(안락사)": "died",
}

SPECIES = {"개": "dog", "고양이": "cat"}
OTHER_SPECIES = "other"
SEXES = {"M": "male", "F": "female"}
UNKNOWN_SEX = "unknown"
NEUTERED = {"Y": True, "N": False}

UNKNOWN_BREED = "기타"
UNSPECIFIED_BREEDS = frozenset({UNKNOWN_BREED, "기타축종"})
# 보호소가 직접 적은 이름 → 공공데이터의 공식 품종 이름
OFFICIAL_BREED_NAMES = {"웰시코기": "웰시 코기 펨브로크"}
SPECIES_PREFIX = re.compile(r"^\[[^\]]*\]\s*")
HANGUL = re.compile("[가-힣]")
# '엄마는 소형견'처럼 품종 대신 어미를 설명한 문구
MOTHER_DESCRIPTION = re.compile("엄마[는가]")

COLOR_GROUPS = {
    "white": re.compile("흰|백|하양|하얀|화이트|아이보리|턱시도|젖소|삼색|카오스"),
    "black": re.compile("검|흑|까만|블랙|턱시도|젖소|삼색|카오스"),
    "brown": re.compile(
        "갈|황|누런|누렁|노랑|노란|금|레몬|겨자|베이지|크림|탄|고동|초콜|쵸콜|초코"
        "|치즈|브라운|살구|붉|적색|밤색|빨간|인절미|삼색|카오스"
    ),
    # '검은색', '옅은색'에 들어 있는 '은색'은 회색이 아니다
    "gray": re.compile("회|그레이|실버|(?<![가-힣])은색"),
    "striped": re.compile("줄무늬|호반|호랑이|호피|고등어|태비|테비|브린들"),
}

MAX_WEIGHT_KG = 100
WEIGHT_NUMBER = re.compile(r"\d*\.?\d+")
DECIMAL_COMMA = re.compile(r"(?<=\d),(?=\d)")
# 소수점을 빠뜨린 표기. '063'은 0.63kg
MISSING_DECIMAL_POINT = re.compile(r"^0(\d\d)$")

WRITTEN_AGE = re.compile(r"(?P<birth_year>\d{4})(?P<newborn>\(\d+일미만\))?")
# 이 체중부터는 생후 60일 미만으로 보지 않는다
NEWBORN_WEIGHT_LIMITS_KG = {"dog": 7}
OTHER_NEWBORN_WEIGHT_LIMIT_KG = 2
# '3살', '2y', '2~3개월'. '1.5개월'과 '2개월 미만'은 60일 미만과 모순되지 않는다
OLDER_THAN_NEWBORN = re.compile(
    r"\d\s*[yY살세]"
    r"|(?<![\d.])(?:[2-9]|[1-9]\d)(?:\.\d+)?\s*개월(?!령?\s*(?:미만|이하))"
)

ERROR_KM_DIGITS = 1


@dataclass(frozen=True)
class Age:
    """공고에 적힌 나이. birth_year 가 None 이면 모르는 것이다."""

    birth_year: int | None = None
    is_newborn: bool = False


@dataclass(frozen=True)
class PlacedNotice:
    """지도 위 위치와 보호소 순번이 정해진 공고."""

    row: NoticeRow
    location: Location
    shelter_index: int


@dataclass(frozen=True)
class NoticeCounts:
    """수집한 공고를 처리한 결과별 건수. unlocated 는 보호 종료 공고도 센다."""

    total: int
    protected: int
    excluded: int
    unlocated: int
    shown: int
    closed: int


class ShelterTable:
    """공고에 적힌 보호소를 중복 없이 모으고 순번을 매긴다."""

    def __init__(self, rows: Sequence[NoticeRow]) -> None:
        # 같은 보호소의 주소 표기가 여러 가지면 먼저 나온 공고를 따른다
        first_rows = {_shelter_key(row): row for row in reversed(rows)}
        self._indexes = {key: index for index, key in enumerate(first_rows)}
        self.records = [_to_shelter_record(row) for row in first_rows.values()]

    def index_of(self, row: NoticeRow) -> int:
        """공고를 올린 보호소의 순번."""
        return self._indexes[_shelter_key(row)]


class NoticeCatalog:
    """수집한 공고를 표시, 제외, 보호 종료로 나누고 화면 자료로 바꾼다."""

    def __init__(
        self,
        snapshot: Snapshot,
        screenings: dict[str, Screening],
        locations: dict[str, Location],
    ) -> None:
        """screenings 와 locations 는 공고 id 로 찾는 검수 판정과 위치다."""
        self._snapshot = snapshot
        self._screenings = screenings
        self._locations = locations

        rows = snapshot.rows
        protected = [row for row in rows if row["processState"] == PROTECTED_STATE]
        accepted = [row for row in protected if not self._screening_of(row).is_excluded]
        closed = [row for row in rows if self._was_lost(row)]
        self.shown_rows = [row for row in accepted if self._has_location(row)]
        self._closed_rows = [row for row in closed if self._has_location(row)]
        self._shelters = ShelterTable(self.shown_rows + self._closed_rows)
        self.counts = NoticeCounts(
            total=len(rows),
            protected=len(protected),
            excluded=len(protected) - len(accepted),
            unlocated=sum(not self._has_location(row) for row in accepted + closed),
            shown=len(self.shown_rows),
            closed=len(self._closed_rows),
        )

    def to_core(self, find_sizes: Callable[[str], list[tuple[int, int]]]) -> dict:
        """첫 화면에 필요한 자료. find_sizes 는 공고 id 로 사진 크기를 찾는 함수다."""
        return {
            "meta": self._meta(),
            "shelters": self._shelters.records,
            "notices": [
                to_notice_record(
                    self._place(row),
                    self._screening_of(row),
                    find_sizes(row["desertionNo"]),
                )
                for row in self.shown_rows
            ],
        }

    def to_more(self) -> dict:
        """첫 화면을 그린 뒤에 받는 자료."""
        return {
            "closed": [to_closed_record(self._place(row)) for row in self._closed_rows],
            "officialShelters": to_official_shelters(self._snapshot.shelters),
        }

    def _screening_of(self, row: NoticeRow) -> Screening:
        return self._screenings[row["desertionNo"]]

    def _was_lost(self, row: NoticeRow) -> bool:
        """보호가 끝난 실종 동물인지 확인한다.

        소유자가 포기한 동물은 실종 동물이 아니고, 적힌 장소가 소유자의 집일 수 있어
        뺀다. 소유자가 찾아간 동물은 소유자가 확인돼 검수에서 제외됐더라도 남긴다.
        """
        state = row["processState"]
        if state == RETURNED_STATE:
            return True
        return state in OUTCOMES and not self._screening_of(row).is_excluded

    def _has_location(self, row: NoticeRow) -> bool:
        return row["desertionNo"] in self._locations

    def _place(self, row: NoticeRow) -> PlacedNotice:
        location = self._locations[row["desertionNo"]]
        return PlacedNotice(row, location, self._shelters.index_of(row))

    def _meta(self) -> dict:
        return {
            "collectedAt": self._snapshot.collected_at.strftime(COLLECTED_AT_FORMAT),
            "firstDay": self._snapshot.first_day,
            "lastDay": self._snapshot.last_day,
            "totalCount": self.counts.total,
            "protectedCount": self.counts.protected,
            "excludedCount": self.counts.excluded,
            "shownCount": self.counts.shown,
        }


def to_notice_record(
    notice: PlacedNotice, screening: Screening, photo_sizes: list[tuple[int, int]]
) -> dict:
    """보호 중인 공고 한 건. 발견 장소와 특이사항은 검수를 거친 것만 쓴다."""
    row = notice.row
    age = read_age(row)
    is_remark_written = has_content(_text(row, "specialMark"))
    flags = {
        "isNewborn": age.is_newborn,
        "isRemarkHidden": is_remark_written and not screening.remark,
        "hasGraphicPhoto": screening.has_graphic_photo,
        "isAdoptionPending": screening.is_adoption_pending,
        "isHandedOver": screening.is_handed_over,
    }
    return {
        **_common_fields(notice),
        "neutered": NEUTERED.get(_text(row, "neuterYn")),
        "birthYear": age.birth_year,
        "noticeEnd": row["noticeEdt"],
        "foundPlace": screening.found_place,
        "remark": screening.remark,
        "photos": [list(size) for size in photo_sizes],
        **{name: True for name, is_set in flags.items() if is_set},
    }


def to_closed_record(notice: PlacedNotice) -> dict:
    """보호가 끝난 공고 한 건. 특이사항과 발견 장소 원문은 넣지 않는다."""
    outcome = OUTCOMES[notice.row["processState"]]
    return {**_common_fields(notice), "outcome": outcome}


def to_official_shelters(rows: Iterable[ShelterRow]) -> list[dict]:
    """국가동물보호정보시스템의 보호소 목록. 같은 보호소는 한 번만 넣는다."""
    contacts = dict.fromkeys(
        (_text(row, "orgNm"), _text(row, "careNm"), _text(row, "careTel"))
        for row in rows
    )
    return [
        {"district": district, "name": name, "tel": tel}
        for district, name, tel in contacts
    ]


def clean_breed_name(row: NoticeRow) -> str:
    """품종이 '기타'로 분류된 공고는 보호소가 직접 적은 이름을 쓴다."""
    breed = _text(row, "kindNm")
    if breed not in UNSPECIFIED_BREEDS:
        return breed
    written_name = SPECIES_PREFIX.sub("", _text(row, "kindFullNm"))
    if not _is_breed_name(written_name):
        return UNKNOWN_BREED
    return OFFICIAL_BREED_NAMES.get(written_name, written_name)


def classify_colors(color: str) -> list[str]:
    """보호소마다 다르게 적는 색 이름을 다섯 계열로 나눈다. '갈색&흰색' → 흰색, 갈색."""
    return [group for group, pattern in COLOR_GROUPS.items() if pattern.search(color)]


def parse_weight(text: str) -> float | None:
    """'3,5(Kg)' → 3.5. 읽을 수 없거나 있을 수 없는 값이면 None."""
    number = WEIGHT_NUMBER.search(DECIMAL_COMMA.sub(".", text))
    if number is None:
        return None
    weight = float(MISSING_DECIMAL_POINT.sub(r"0.\1", number[0]))
    return weight if 0 < weight < MAX_WEIGHT_KG else None


def read_age(row: NoticeRow) -> Age:
    """'60일 미만' 표기가 체중이나 특이사항과 모순되면 나이를 모르는 것으로 본다."""
    written_age = WRITTEN_AGE.match(_text(row, "age"))
    if written_age is None:
        return Age()
    is_newborn = written_age["newborn"] is not None
    if is_newborn and _looks_older_than_newborn(row):
        return Age()
    return Age(int(written_age["birth_year"]), is_newborn)


def _looks_older_than_newborn(row: NoticeRow) -> bool:
    limit = NEWBORN_WEIGHT_LIMITS_KG.get(_species(row), OTHER_NEWBORN_WEIGHT_LIMIT_KG)
    weight = parse_weight(_text(row, "weight")) or 0
    return weight >= limit or bool(OLDER_THAN_NEWBORN.search(_text(row, "specialMark")))


def _is_breed_name(name: str) -> bool:
    return (
        name not in UNSPECIFIED_BREEDS
        and HANGUL.search(name) is not None
        and MOTHER_DESCRIPTION.match(name) is None
    )


def _common_fields(notice: PlacedNotice) -> dict:
    """보호 중인 공고와 보호가 끝난 공고에 모두 들어가는 항목."""
    row, location = notice.row, notice.location
    longitude, latitude = location.position
    color = _text(row, "colorCd")
    return {
        "id": row["desertionNo"],
        "noticeNo": row["noticeNo"],
        "species": _species(row),
        "breed": clean_breed_name(row),
        "color": color,
        "colorGroups": classify_colors(color),
        "sex": SEXES.get(_text(row, "sexCd"), UNKNOWN_SEX),
        "weightKg": parse_weight(_text(row, "weight")),
        "foundDay": row["happenDt"],
        "noticeStart": row["noticeSdt"],
        "district": _text(row, "orgNm"),
        "shelter": notice.shelter_index,
        "lng": longitude,
        "lat": latitude,
        "errorKm": round(location.radius_km, ERROR_KM_DIGITS),
        "placeLabel": location.label,
    }


def _species(row: NoticeRow) -> str:
    return SPECIES.get(_text(row, "upKindNm"), OTHER_SPECIES)


def _shelter_key(row: NoticeRow) -> tuple[str, str]:
    return _text(row, "careNm"), _text(row, "careTel")


def _to_shelter_record(row: NoticeRow) -> dict:
    return {
        "name": _text(row, "careNm"),
        "tel": _text(row, "careTel"),
        "address": _text(row, "careAddr"),
    }


def _text(row: NoticeRow, field: str) -> str:
    """값이 없으면 빈 문자열. 연속된 공백은 한 칸으로 줄인다."""
    return one_line(row.get(field))
