"""인증키와 네트워크 없이 가상 공고로 사이트를 만든다. 로컬 개발과 자동 테스트에 쓴다.

실행: cd map && python -m pipeline.sample
"""

import os
import random
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from itertools import cycle, islice
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

from .api_rows import NoticeRow
from .checks import CheckCriteria, verify_site
from .geocoding.location import Level, Location
from .notices import OUTCOMES, PROTECTED_STATE, NoticeCatalog
from .photos import CARD_FOLDER, PIN_FOLDER, PIN_SIZE, photo_paths
from .public_api import KST, Snapshot
from .screening.result import Screening
from .settings import API_KEY_VARIABLE, Settings
from .site_builder import SITE_DIR, BuildInfo, SiteBuilder

RANDOM_SEED = 20261225
OUTPUT_DIR_VARIABLE = "OUTPUT_DIR"

DAY_FORMAT = "%Y%m%d"
WINDOW_DAYS = 30
NOTICE_PERIOD = timedelta(days=10)
# 공고 종료까지 남은 일수. 10일이면 오늘 등록된 공고다.
# 화면이 신규 공고를 소개할 만큼(10건 이상) 오늘 등록분을 늘린다
ORDINARY_DAYS_LEFT = (10, 10, 10, 8, 7, 6, 4, 3)

SHOWN_COUNT = 60
EXCLUDED_COUNT = 2
CLOSED_COUNT = 12

SHELTER_PHONE = "000-0000-0000"
NEWBORN_WEIGHT_KG = 0.4
MAX_AGE_YEARS = 12
# 좁은 격자에 놓아 같은 지점에 겹친 공고도 생기게 한다. 0.004도는 약 400m
GRID_OFFSETS = (-0.004, 0.0, 0.004)

NOTHING_FOUND = Screening()

type Color = tuple[int, int, int]
type Point = tuple[float, float]


@dataclass(frozen=True)
class Town:
    """예시 공고를 놓을 동네와 관할."""

    district: str
    name: str
    lng: float
    lat: float


@dataclass(frozen=True)
class Animal:
    """동물 종류와 보호소가 적을 만한 값."""

    species: str
    breeds: tuple[str, ...]
    max_weight_kg: float
    share: int


@dataclass(frozen=True)
class Case:
    """화면이 다르게 다뤄야 하는 공고의 특징. 기본값은 평범한 공고다."""

    name: str
    state: str = PROTECTED_STATE
    days_left_options: tuple[int, ...] = ORDINARY_DAYS_LEFT
    photo_count: int = 1
    error_km: float = 0.3
    is_newborn: bool = False
    is_remark_hidden: bool = False
    screening: Screening = NOTHING_FOUND


@dataclass(frozen=True)
class SampleNotice:
    """가상 공고 한 건. 실제 실행의 수집, 지오코딩, 검수, 사진 단계가 만드는 값이다."""

    row: NoticeRow
    location: Location
    screening: Screening
    photo_count: int

    @property
    def id(self) -> str:
        """공고 id."""
        return self.row["desertionNo"]


CROWDED_TOWN = Town("서울특별시 마포구", "연남동", 126.923, 37.562)
OTHER_TOWNS = (
    Town("서울특별시 송파구", "잠실동", 127.086, 37.511),
    Town("인천광역시 연수구", "송도동", 126.643, 37.383),
    Town("경기도 수원시", "인계동", 127.029, 37.266),
    Town("경기도 고양시", "주엽동", 126.761, 37.670),
    Town("강원특별자치도 춘천시", "효자동", 127.735, 37.868),
    Town("강원특별자치도 강릉시", "교동", 128.878, 37.766),
    Town("충청북도 청주시", "복대동", 127.430, 36.635),
    Town("충청남도 천안시", "불당동", 127.108, 36.816),
    Town("세종특별자치시", "조치원읍", 127.298, 36.601),
    Town("대전광역시 유성구", "궁동", 127.350, 36.362),
    Town("전북특별자치도 전주시", "효자동", 127.108, 35.811),
    Town("전남광주통합특별시 여수시", "학동", 127.662, 34.761),
    Town("대구광역시 수성구", "범어동", 128.626, 35.859),
    Town("부산광역시 해운대구", "좌동", 129.170, 35.170),
    Town("경상남도 창원시", "상남동", 128.683, 35.222),
    Town("제주특별자치도 제주시", "노형동", 126.477, 33.483),
)

ANIMALS = (
    Animal("개", ("믹스견", "말티즈", "푸들", "진도견"), max_weight_kg=25, share=7),
    Animal("고양이", ("한국 고양이", "믹스묘"), max_weight_kg=6, share=3),
    Animal("기타", ("토끼", "햄스터"), max_weight_kg=3, share=1),
)

SHOWN_CASES = (
    Case("평범한 공고"),
    Case("사진 여러 장", photo_count=4),
    Case("사진 없음", photo_count=0),
    Case("가림 사진", screening=Screening(has_graphic_photo=True)),
    Case("종료 임박", days_left_options=(0, 1, 2), photo_count=2),
    Case("공고 종료", days_left_options=(-1, -4)),
    Case("입양 예정", screening=Screening(is_adoption_pending=True)),
    Case("위치 불명확", error_km=8.0),
    Case("인계 장소", screening=Screening(is_handed_over=True)),
    Case("특이사항 숨김", is_remark_hidden=True),
    Case("60일 미만", is_newborn=True),
)
EXCLUDED_CASES = (
    Case("소유자 확인", photo_count=0, screening=Screening(is_excluded=True)),
)
CLOSED_CASES = tuple(Case(state, state=state, photo_count=0) for state in OUTCOMES)

MAIN_PHOTO_SIZE = (720, 540)
EXTRA_PHOTO_SIZE = (480, 640)
WEBP_QUALITY = 70
# 예시 사진은 용량보다 저장 속도가 중요해 가장 빠른 방식을 쓴다
WEBP_METHOD = 0

FUR_COLORS: dict[str, Color] = {
    "흰색": (244, 240, 232),
    "검정색": (72, 68, 66),
    "갈색": (170, 116, 72),
    "갈색&흰색": (208, 164, 120),
    "크림색": (236, 212, 168),
    "회색": (152, 152, 158),
    "기타(고등어)": (128, 122, 108),
    "기타(삼색)": (226, 152, 88),
}
BACKGROUND_COLORS: tuple[Color, ...] = (
    (196, 220, 208),
    (212, 206, 230),
    (240, 222, 196),
    (196, 212, 232),
)
EYE_WHITE: Color = (255, 255, 255)
PUPIL: Color = (30, 28, 28)
NOSE: Color = (96, 60, 60)

# 얼굴 중심이 (0, 0), 반지름이 1인 좌표로 적은 왼쪽 귀의 꼭짓점
LEFT_EARS: dict[str, tuple[Point, ...]] = {
    "개": ((-0.6, -0.8), (-1.3, -0.5), (-1.2, 0.5), (-0.8, 0.4)),
    "고양이": ((-0.95, -0.3), (-0.85, -1.4), (-0.1, -0.95)),
    "기타": ((-0.6, -0.7), (-0.7, -1.7), (-0.3, -1.7), (-0.1, -0.9)),
}
# 얼굴 반지름은 사진의 짧은 변의 1/4
FACE_RADIUS_RATIO = 0.25


class SampleFactory:
    """가상 공고를 만든다. 시드를 고정해 같은 날에는 항상 같은 공고가 나온다."""

    def __init__(self, collected_at: datetime) -> None:
        self._collected_at = collected_at
        self._random = random.Random(RANDOM_SEED)

    def create_all(self) -> list[SampleNotice]:
        """한 동네에 모든 특징을 한 건씩 모으고 나머지는 전국에 흩어 놓는다."""
        crowded = [(case, CROWDED_TOWN) for case in SHOWN_CASES]
        placements = [
            *crowded,
            *_scatter(SHOWN_CASES, SHOWN_COUNT - len(crowded)),
            *_scatter(EXCLUDED_CASES, EXCLUDED_COUNT),
            *_scatter(CLOSED_CASES, CLOSED_COUNT),
        ]
        return [
            self._create(number, case, town)
            for number, (case, town) in enumerate(placements, start=1)
        ]

    def _create(self, number: int, case: Case, town: Town) -> SampleNotice:
        days_left = self._random.choice(case.days_left_options)
        notice_end = self._collected_at + timedelta(days=days_left)
        notice_start = notice_end - NOTICE_PERIOD
        row = {
            "desertionNo": f"9{number:014d}",
            "noticeNo": f"예시-{town.name}-{self._collected_at:%Y}-{number:05d}",
            "processState": case.state,
            "happenDt": notice_start.strftime(DAY_FORMAT),
            "noticeSdt": notice_start.strftime(DAY_FORMAT),
            "noticeEdt": notice_end.strftime(DAY_FORMAT),
            "happenPlace": f"{town.name} 주민센터 인근",
            "specialMark": f"예시 공고({case.name})",
            **self._animal_fields(),
            **(self._newborn_fields() if case.is_newborn else {}),
            **_shelter_fields(town),
        }
        location = self._locate(case, town)
        return SampleNotice(row, location, _screen(row, case), case.photo_count)

    def _animal_fields(self) -> dict:
        animal = self._random.choices(ANIMALS, [kind.share for kind in ANIMALS])[0]
        breed = self._random.choice(animal.breeds)
        weight_kg = self._random.uniform(1, animal.max_weight_kg)
        birth_year = self._collected_at.year - self._random.randint(1, MAX_AGE_YEARS)
        return {
            "upKindNm": animal.species,
            "kindNm": breed,
            "kindFullNm": f"[{animal.species}] {breed}",
            "colorCd": self._random.choice(list(FUR_COLORS)),
            "age": f"{birth_year}(년생)",
            "weight": f"{weight_kg:.1f}(Kg)",
            "sexCd": self._random.choice("MFQ"),
            "neuterYn": self._random.choice("YNU"),
        }

    def _newborn_fields(self) -> dict:
        return {
            "age": f"{self._collected_at.year}(60일미만)(년생)",
            "weight": f"{NEWBORN_WEIGHT_KG}(Kg)",
        }

    def _locate(self, case: Case, town: Town) -> Location:
        longitude = town.lng + self._random.choice(GRID_OFFSETS)
        latitude = town.lat + self._random.choice(GRID_OFFSETS)
        location = Location((longitude, latitude), Level.TOWN, case.error_km, town.name)
        return location.rounded()


class SamplePhotos:
    """가상 공고의 사진. 도형으로 그린 동물 얼굴이다."""

    def __init__(self, notices: Sequence[SampleNotice]) -> None:
        self._notices = {notice.id: notice for notice in notices}

    def sizes(self, notice_id: str) -> list[tuple[int, int]]:
        """공고 사진의 (너비, 높이) 목록."""
        photo_count = self._notices[notice_id].photo_count
        all_sizes = [MAIN_PHOTO_SIZE, *[EXTRA_PHOTO_SIZE] * photo_count]
        return all_sizes[:photo_count]

    def export(self, output_dir: Path) -> None:
        """핀 사진과 카드 사진을 저장한다."""
        for folder in (PIN_FOLDER, CARD_FOLDER):
            (output_dir / folder).mkdir()
        for notice in self._notices.values():
            photos = self._draw_photos(notice)
            pins = [ImageOps.fit(photo, PIN_SIZE) for photo in photos[:1]]
            paths = photo_paths(notice.id, len(photos))
            for path, image in zip(paths, [*pins, *photos]):
                _save_webp(image, output_dir / path)

    def _draw_photos(self, notice: SampleNotice) -> list[Image.Image]:
        first_color = int(notice.id) % len(BACKGROUND_COLORS)
        colors = islice(cycle(BACKGROUND_COLORS), first_color, None)
        return [
            draw_animal(notice.row, Image.new("RGB", size, color))
            for size, color in zip(self.sizes(notice.id), colors)
        ]


class FaceSketch:
    """얼굴 중심이 (0, 0), 반지름이 1인 좌표를 사진의 픽셀로 옮겨 그린다."""

    def __init__(self, image: Image.Image) -> None:
        self._draw = ImageDraw.Draw(image)
        self._center = (image.width / 2, image.height / 2)
        self._radius = min(image.size) * FACE_RADIUS_RATIO

    def polygon(self, points: Iterable[Point], color: Color) -> None:
        """꼭짓점을 이은 도형."""
        self._draw.polygon([self._to_pixel(point) for point in points], fill=color)

    def circle(self, center: Point, radius: float, color: Color) -> None:
        """중심과 반지름으로 그린 원."""
        self._draw.circle(self._to_pixel(center), radius * self._radius, fill=color)

    def _to_pixel(self, point: Point) -> Point:
        x, y = point
        center_x, center_y = self._center
        return center_x + x * self._radius, center_y + y * self._radius


def draw_animal(row: NoticeRow, image: Image.Image) -> Image.Image:
    """공고의 동물 종류와 털색에 맞는 얼굴을 그린다."""
    sketch = FaceSketch(image)
    fur = FUR_COLORS[row["colorCd"]]
    left_ear = LEFT_EARS[row["upKindNm"]]
    right_ear = [(-x, y) for x, y in left_ear]
    sketch.polygon(left_ear, fur)
    sketch.polygon(right_ear, fur)
    sketch.circle((0, 0), 1, fur)
    for eye in ((-0.4, -0.15), (0.4, -0.15)):
        sketch.circle(eye, 0.2, EYE_WHITE)
        sketch.circle(eye, 0.12, PUPIL)
    sketch.circle((0, 0.35), 0.14, NOSE)
    return image


def build_sample_site(
    settings: Settings, site_dir: Path, collected_at: datetime
) -> None:
    """가상 공고를 실제 실행과 같은 변환, 빌드, 점검에 통과시킨다."""
    notices = SampleFactory(collected_at).create_all()
    photos = SamplePhotos(notices)
    catalog = NoticeCatalog(
        create_snapshot(notices, collected_at),
        screenings={notice.id: notice.screening for notice in notices},
        locations={notice.id: notice.location for notice in notices},
    )
    SiteBuilder(settings, [photos], site_dir).build(
        catalog.to_core(photos.sizes),
        catalog.to_more(),
        BuildInfo.from_time(collected_at),
    )
    criteria = CheckCriteria(minimum_shown_count=SHOWN_COUNT, checked_at=collected_at)
    verify_site(settings.output_dir, criteria)


def create_snapshot(
    notices: Iterable[SampleNotice], collected_at: datetime
) -> Snapshot:
    """가상 공고를 API 에서 받은 것과 같은 형태로 묶는다."""
    first_day = collected_at - timedelta(days=WINDOW_DAYS)
    towns = (CROWDED_TOWN, *OTHER_TOWNS)
    return Snapshot(
        collected_at=collected_at,
        first_day=first_day.strftime(DAY_FORMAT),
        last_day=collected_at.strftime(DAY_FORMAT),
        rows=[notice.row for notice in notices],
        shelters=[_shelter_fields(town) for town in towns],
    )


def read_sample_settings(environ: Mapping[str, str] = os.environ) -> Settings:
    """출력 폴더만 환경 변수를 따른다. 예시 사이트에는 방문 통계를 붙이지 않는다."""
    return Settings.from_env(
        {
            API_KEY_VARIABLE: "sample",
            OUTPUT_DIR_VARIABLE: environ.get(OUTPUT_DIR_VARIABLE, ""),
        }
    )


def main() -> None:
    """출력 폴더(기본 map/dist)에 예시 사이트를 만든다."""
    settings = read_sample_settings()
    build_sample_site(settings, SITE_DIR, datetime.now(KST))
    print(f"예시 사이트를 만들었습니다: {settings.output_dir}")


def _scatter(cases: Sequence[Case], count: int) -> Iterable[tuple[Case, Town]]:
    return islice(zip(cycle(cases), cycle(OTHER_TOWNS)), count)


def _save_webp(image: Image.Image, path: Path) -> None:
    image.save(path, quality=WEBP_QUALITY, method=WEBP_METHOD)


def _screen(row: NoticeRow, case: Case) -> Screening:
    return replace(
        case.screening,
        found_place=row["happenPlace"],
        remark="" if case.is_remark_hidden else row["specialMark"],
    )


def _shelter_fields(town: Town) -> dict:
    return {
        "orgNm": town.district,
        "careNm": f"{town.district} 예시 보호소",
        "careTel": SHELTER_PHONE,
        "careAddr": f"{town.district} {town.name}",
    }


if __name__ == "__main__":
    main()
