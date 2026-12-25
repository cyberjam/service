"""발견 장소를 찾는 규칙을 가상의 작은 지역으로 확인한다. 지명은 모두 지어낸 것이다."""

import json
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq
import pytest

from pipeline.geocoding.jurisdiction import find_districts
from pipeline.geocoding.locate import locate
from pipeline.geocoding.location import Level
from pipeline.geocoding.place import read_place
from pipeline.geocoding.points import COORDINATE_SCALE
from pipeline.geocoding.reference import UNKNOWN_TOWN, Reference

DALBIT, BYEOLBIT, NARAE, MULGYEOL = 99111, 99113, 99200, 99300
DAEJEON_JUNG, ULSAN_JUNG = 99400, 99500
DISTRICTS = [
    (DALBIT, "해솔시달빛구", "경기도", 3e8, 127.1, 37.1),
    (BYEOLBIT, "해솔시별빛구", "경기도", 1e8, 127.25, 37.05),
    (NARAE, "나래군", "경기도", 2e8, 127.7, 37.05),
    (MULGYEOL, "물결시", "강원특별자치도", 1e8, 128.5, 37.5),
    (DAEJEON_JUNG, "중구", "대전광역시", 1e8, 127.4, 36.3),
    (ULSAN_JUNG, "중구", "울산광역시", 1e8, 129.3, 35.5),
]

# 읍면동은 한 변이 0.1도(약 10km)인 정사각형이다. 값은 (이름, 남서쪽 모서리)
TOWN_SIDE = 0.1
DAWN_1, DAWN_2, SUNSET, MORNING = 99111001, 99111002, 99111003, 99113001
NARAE_TOWN, SKY, WAVE, GINKGO = 99200001, 99200002, 99300001, 99500001
TOWNS = {
    DAWN_1: ("새벽1동", 127.0, 37.0),
    DAWN_2: ("새벽2동", 127.1, 37.0),
    SUNSET: ("노을동", 127.0, 37.1),
    MORNING: ("아침동", 127.2, 37.0),
    NARAE_TOWN: ("나래읍", 127.6, 37.0),
    SKY: ("하늘면", 127.7, 37.0),
    WAVE: ("파도동", 128.45, 37.45),
    GINKGO: ("은행나무동", 129.25, 35.45),
}

# (시군구, 이름) → 지점마다 (경도, 위도, 추가로 저장하는 값)
ROADS = {
    (DALBIT, "은하로"): [
        (127.01, 37.05, 1000, DAWN_1),
        (127.03, 37.05, 1000, DAWN_1),
        (127.05, 37.05, 1000, DAWN_1),
    ],
    (DALBIT, "바람길"): [(127.02, 37.15, 300, SUNSET), (127.12, 37.03, 300, DAWN_2)],
    # 양 끝이 13km 떨어진 도로는 중간 지점이 의미가 없다
    (NARAE, "솔숲로"): [(127.61, 37.05, 9000, NARAE_TOWN), (127.76, 37.05, 9000, SKY)],
}
ADDRESSES = {
    (DALBIT, "은하로"): [
        (127.02, 37.05, 10),
        (127.03, 37.05, 30),
        (127.0302, 37.05, 30),
        (127.05, 37.05, 90),
    ],
    (DALBIT, "은하로30번길"): [(127.03, 37.052, 5)],
    (DALBIT, "등대로"): [(127.06, 37.02, 1), (127.062, 37.02, 9)],
    (DALBIT, "너른로"): [(127.02, 37.02, 7), (127.06, 37.02, 7)],
}
LOTS = {
    (NARAE, "솔잎리"): [
        (127.72, 37.03, 123),
        (127.7202, 37.03, 123),
        (127.73, 37.04, 200),
        (127.72, 37.03, 300),
        (127.77, 37.03, 300),
    ]
}
VILLAGES = {
    (NARAE, "솔잎리"): [(127.725, 37.035, SKY)],
    (NARAE, "돌담리"): [(127.62, 37.02, NARAE_TOWN), (127.78, 37.08, SKY)],
    (NARAE, "하늘면"): [(127.74, 37.06, SKY)],
    (DALBIT, "연리"): [(127.08, 37.08, DAWN_1)],
    # 새벽2동의 서쪽 경계(127.1)에서 0.3km, 1km 떨어진 마을
    (DALBIT, "솔밭마을"): [(127.0966, 37.03, UNKNOWN_TOWN)],
    (DALBIT, "갈대마을"): [(127.0887, 37.03, UNKNOWN_TOWN)],
}
FACILITIES = {
    (DALBIT, "달맞이공원"): [(127.04, 37.06)],
    (DALBIT, "목련아파트"): [(127.05, 37.16)],
    (DALBIT, "별똥별휴게소식당"): [(127.15, 37.05)],
    (DALBIT, "초록식당본점"): [(127.15, 37.05)],
    # 새벽2동의 서쪽 경계에서 0.5km, 2km 떨어진 시설
    (DALBIT, "버들공원"): [(127.0944, 37.05)],
    (DALBIT, "느티공원"): [(127.0775, 37.05)],
    (DALBIT, "노을고등학교"): [(127.06, 37.17)],
    (DALBIT, "한솔중학교"): [(127.06, 37.18)],
    (DALBIT, "한빛마트본점"): [(127.02, 37.02), (127.15, 37.08)],
    (DALBIT, "해솔시청"): [(127.07, 37.07)],
    (BYEOLBIT, "해솔시청"): [(127.07, 37.07)],
    (DALBIT, "달빛구청"): [(127.03, 37.12)],
    (DAEJEON_JUNG, "대전역"): [(127.43, 36.33)],
}


def write_points(path: Path, points: dict, extra_columns: tuple[str, ...] = ()) -> None:
    """tools/geocoding_reference 가 만드는 표와 같은 형식으로 쓴다."""
    keys = sorted(points)
    columns = {
        "district": [district for district, _ in keys],
        "name": [name for _, name in keys],
    }
    for index, column in enumerate(("x", "y", *extra_columns)):
        scale = COORDINATE_SCALE if column in ("x", "y") else 1
        columns[column] = [
            [round(spot[index] * scale) for spot in points[key]] for key in keys
        ]
    pq.write_table(pa.table(columns), path)


def write_towns(path: Path) -> None:
    half = round(TOWN_SIDE / 2 * COORDINATE_SCALE)
    rows = [
        {
            "code": code,
            "name": name,
            "area": 100_000_000,
            "x": round((west + TOWN_SIDE / 2) * COORDINATE_SCALE),
            "y": round((south + TOWN_SIDE / 2) * COORDINATE_SCALE),
            "ring_sizes": [4],
            "border_x": [-half, half, half, -half],
            "border_y": [-half, -half, half, half],
        }
        for code, (name, west, south) in TOWNS.items()
    ]
    pq.write_table(pa.Table.from_pylist(rows), path)


@pytest.fixture(scope="module")
def reference(tmp_path_factory) -> Reference:
    directory = tmp_path_factory.mktemp("ref")
    joint_centers = {f"{DALBIT} {BYEOLBIT}": [127.15, 37.1]}
    source = {"districts": DISTRICTS, "jointCenters": joint_centers}
    (directory / "districts.json").write_text(json.dumps(source), "utf-8")
    write_towns(directory / "towns.parquet")
    write_points(directory / "roads.parquet", ROADS, ("length", "town"))
    write_points(directory / "addresses.parquet", ADDRESSES, ("number",))
    write_points(directory / "lots.parquet", LOTS, ("number",))
    write_points(directory / "villages.parquet", VILLAGES, ("town",))
    write_points(directory / "facilities.parquet", FACILITIES)
    return Reference(directory)


DALBIT_GU, HAESOL, NARAE_GUN = "경기도 해솔시 달빛구", "경기도 해솔시", "경기도 나래군"


@pytest.mark.parametrize(
    ("organization", "written", "level", "label"),
    [
        # 도로명주소
        (DALBIT_GU, "은하로 30", Level.ADDRESS, "은하로 30"),
        (DALBIT_GU, "새벽동 은하로 33-2 앞", Level.ADDRESS, "은하로 30"),
        (DALBIT_GU, "은하로30번길 5", Level.ADDRESS, "은하로30번길 5"),
        (DALBIT_GU, "은하로28번길 7", Level.ADDRESS, "은하로 30 갈림길"),
        # 도로의 중간
        (DALBIT_GU, "은하로 산책로", Level.ROAD, "은하로"),
        (DALBIT_GU, "은하로 60", Level.ROAD, "은하로"),
        (DALBIT_GU, "등대로 화단", Level.ROAD, "등대로"),
        # 지번. 앞에 붙은 읍·면 이름은 떼고 찾는다
        (NARAE_GUN, "하늘면솔잎리 123-4", Level.LOT, "솔잎리 123"),
        # 시설·상호
        (DALBIT_GU, "달맞이공원 화장실 옆", Level.FACILITY, "달맞이공원"),
        (DALBIT_GU, "노을동 목련 아파트앞", Level.FACILITY, "목련아파트"),
        (DALBIT_GU, "노을고 정문", Level.FACILITY, "노을고등학교"),
        (DALBIT_GU, "새벽2동 버들공원", Level.FACILITY, "버들공원"),
        (DALBIT_GU, "한솔중 후문", Level.FACILITY, "한솔중학교"),
        ("대전광역시 중구", "대전역 광장", Level.FACILITY, "대전역"),
        # 이름을 줄여 적은 시설과 청사
        (DALBIT_GU, "별똥별 휴게소", Level.FACILITY, "별똥별휴게소"),
        (HAESOL, "시청에서 인수", Level.FACILITY, "해솔시청"),
        (DALBIT_GU, "구청 당직실", Level.FACILITY, "달빛구청"),
        # 리·마을
        (NARAE_GUN, "솔잎리 논길", Level.VILLAGE, "솔잎리"),
        (DALBIT_GU, "연리 비닐하우스", Level.VILLAGE, "연리"),
        (NARAE_GUN, "솔잎파출소", Level.VILLAGE, "솔잎리"),
        (DALBIT_GU, "새벽2동 솔밭마을", Level.VILLAGE, "솔밭마을"),
        # 읍면동
        (DALBIT_GU, "새벽2동 골목", Level.TOWN, "새벽2동"),
        (DALBIT_GU, "새벽동 골목", Level.TOWN, "새벽동"),
        (NARAE_GUN, "하늘 야산", Level.TOWN, "하늘면"),
        # 시군구
        (NARAE_GUN, "야산", Level.DISTRICT, "나래군"),
        (HAESOL, "", Level.DISTRICT, "해솔시"),
    ],
)
def test_finds_most_precise_level(reference, organization, written, level, label):
    location = locate(reference, organization, written)

    assert (location.level, location.label) == (level, label)


@pytest.mark.parametrize(
    ("organization", "written", "level", "label"),
    [
        # '308번길'의 앞 두 자리를 건물번호 30으로 읽지 않는다
        (DALBIT_GU, "은하로 308번길 7", Level.ROAD, "은하로"),
        # 양 끝이 먼 도로의 중간이나 흩어진 지점의 가운데는 쓰지 않는다
        (NARAE_GUN, "솔숲로", Level.DISTRICT, "나래군"),
        (DALBIT_GU, "한빛마트본점", Level.DISTRICT, "달빛구"),
        (NARAE_GUN, "돌담리", Level.DISTRICT, "나래군"),
        (NARAE_GUN, "솔잎리 300", Level.VILLAGE, "솔잎리"),
        # 적혀 있는 읍면동에서 멀리 떨어진 시설과 도로는 이름만 같은 다른 곳이다
        (DALBIT_GU, "새벽2동 목련아파트", Level.TOWN, "새벽2동"),
        (DALBIT_GU, "노을동 등대로 9", Level.TOWN, "노을동"),
        (DALBIT_GU, "새벽2동 느티공원", Level.TOWN, "새벽2동"),
        (DALBIT_GU, "새벽2동 갈대마을", Level.TOWN, "새벽2동"),
        # 짧은 말은 앞부분만 같은 다른 시설일 수 있다
        (DALBIT_GU, "초록 식당", Level.DISTRICT, "달빛구"),
        # '중'이 들어 있다고 모두 중학교는 아니다
        (DALBIT_GU, "한솔중안길 옆", Level.DISTRICT, "달빛구"),
        # 괄호 안에 발견 위치가 따로 있으면 청사는 인계한 곳이다
        (HAESOL, "해솔시청(노을동)", Level.TOWN, "노을동"),
        # '나래 야산'의 나래는 나래읍이 아니라 나래군일 수 있다
        (NARAE_GUN, "나래 야산", Level.DISTRICT, "나래군"),
    ],
)
def test_does_not_trust_ambiguous_name(reference, organization, written, level, label):
    location = locate(reference, organization, written)

    assert (location.level, location.label) == (level, label)


def test_same_name_is_chosen_by_written_town(reference):
    in_narae_town = locate(reference, NARAE_GUN, "나래읍 돌담리")
    in_sky_town = locate(reference, NARAE_GUN, "하늘면 돌담리")

    assert in_narae_town.position == (127.62, 37.02)
    assert in_sky_town.position == (127.78, 37.08)


def test_road_segment_is_chosen_by_written_town(reference):
    location = locate(reference, DALBIT_GU, "새벽2동 바람길")

    assert (location.position, location.radius_km) == ((127.12, 37.03), 0.15)


@pytest.mark.parametrize(
    ("written", "radius_km"),
    [("은하로 30", 0.1), ("은하로 35", 0.16), ("은하로30번길 5", 0.1)],
)
def test_radius_grows_with_number_gap(reference, written, radius_km):
    assert locate(reference, DALBIT_GU, written).radius_km == radius_km


@pytest.mark.parametrize(
    ("organization", "written", "radius_km"),
    [
        (DALBIT_GU, "달맞이공원", 0.2),
        (DALBIT_GU, "구청 당직실", 0.3),
        (NARAE_GUN, "솔잎리 123", 0.3),
        (NARAE_GUN, "솔잎리 논길", 1.0),
        # 마을 이름을 짐작했으면 오차를 더 크게 본다
        (NARAE_GUN, "솔잎파출소", 1.5),
    ],
)
def test_radius_depends_on_how_the_place_was_found(
    reference, organization, written, radius_km
):
    assert locate(reference, organization, written).radius_km == radius_km


def test_scattered_buildings_are_not_averaged(reference):
    """번호가 같은 건물이 멀리 떨어져 있으면 가운데가 아니라 그중 하나를 쓴다."""
    location = locate(reference, DALBIT_GU, "너른로 7")

    assert location.position == (127.02, 37.02)


def test_town_center_is_village_of_same_name(reference):
    location = locate(reference, NARAE_GUN, "하늘면")

    assert (location.position, location.label) == ((127.74, 37.06), "하늘면")
    # 넓이 100㎢ 인 원의 반지름
    assert location.radius_km == 5.64


def test_wards_share_one_center_when_none_is_written(reference):
    location = locate(reference, HAESOL, "모르는 곳")

    assert location.position == (127.15, 37.1)


def test_written_ward_is_preferred_to_jurisdiction(reference):
    place = read_place(reference, DALBIT_GU, "별빛구 아침동")

    assert (place.town_name, place.districts) == ("아침동", [BYEOLBIT])


@pytest.mark.parametrize(
    ("organization", "text", "districts"),
    [
        ("경기도 해솔시", "", [DALBIT, BYEOLBIT]),
        ("경기도 해솔시 별빛구", "", [BYEOLBIT]),
        ("경기도 해솔시 달빛별빛구", "", [DALBIT, BYEOLBIT]),
        ("경기도 별빛구", "", [BYEOLBIT]),
        # 군이 시로 바뀌거나, 시·도의 이름이 바뀌거나, 다른 시·도로 옮긴 곳
        ("경기도 나래시", "", [NARAE]),
        ("강원도 물결시", "", [MULGYEOL]),
        ("경기도 물결시", "", [MULGYEOL]),
        ("대전세종통합특별시 중구", "", [DAEJEON_JUNG]),
        # 이름만으로 정할 수 없으면 발견 장소의 지명을 본다
        ("새나라도 중구", "은행나무동공원", [ULSAN_JUNG]),
        ("경기도 새이름시", "나래읍", [NARAE]),
        ("경기도", "해솔시별빛구", [BYEOLBIT]),
        ("울산광역시", "", [ULSAN_JUNG]),
        ("새나라도 중구", "", []),
        ("새나라도 새이름시", "모르는곳", []),
        ("", "", []),
    ],
)
def test_finds_districts(reference, organization, text, districts):
    found = find_districts(reference, organization.split(), text)

    assert [district.code for district in found] == districts


def test_reads_district_from_written_place_without_organization(reference):
    place = read_place(reference, "", "경기 나래군 하늘면")

    assert (place.town_name, place.districts) == ("하늘면", [NARAE])
    assert read_place(reference, "", "모르는 곳") is None
    assert locate(reference, "", "모르는 곳") is None
