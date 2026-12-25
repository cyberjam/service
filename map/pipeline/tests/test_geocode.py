"""공고 목록을 위치로 바꾸는 과정을 실제 기준 데이터로 확인한다. 공고는 모두 지어낸 것이다."""

import subprocess
import sys

import numpy as np
import pyarrow.compute as pc
import pyarrow.parquet as pq
import pytest

import pipeline.geocode as geocode_module
from pipeline.geocode import geocode
from pipeline.geocoding.locate import locate
from pipeline.geocoding.location import Level, Location
from pipeline.geocoding.place import read_place
from pipeline.geocoding.points import distance_km
from pipeline.geocoding.reference import (
    REFERENCE_DIRECTORY,
    TOWNS_PER_DISTRICT,
    Reference,
)
from pipeline.settings import MAP_DIRECTORY

POINT_TABLES = ("addresses", "facilities", "lots", "roads", "villages")
MAX_TOTAL_SIZE, MAX_FILE_SIZE = 25_000_000, 40_000_000
PHONE_NUMBER = r"\d{3,4}\D?\d{4}"


@pytest.fixture(scope="module")
def reference() -> Reference:
    return Reference()


@pytest.fixture
def loaded_reference(monkeypatch, reference) -> None:
    """geocode 를 부를 때마다 기준 데이터를 다시 읽지 않게 한다."""
    monkeypatch.setattr(geocode_module, "Reference", lambda: reference)


def make_row(notice_id: str, organization: object, written: object) -> dict:
    return {"desertionNo": notice_id, "orgNm": organization, "happenPlace": written}


@pytest.mark.usefixtures("loaded_reference")
class TestGeocode:
    def test_returns_location_by_notice_id(self):
        rows = [
            make_row("1", "서울특별시 중구", "세종대로 110 화단"),
            make_row("2", "경기도 수원시 장안구", "정자동 놀이터 옆 풀숲"),
        ]

        locations = geocode(rows)

        assert locations["1"] == Location(
            position=pytest.approx((126.978, 37.566), abs=0.003),
            level=Level.ADDRESS,
            radius_km=0.1,
            label="세종대로 110",
        )
        assert (locations["2"].level, locations["2"].label) == (Level.TOWN, "정자동")

    def test_no_notices(self):
        assert geocode([]) == {}

    @pytest.mark.parametrize(
        "written",
        [
            None,
            "",
            " \t\n",
            "()/·,~",
            "\x00\ufffd",
            "어딘가" * 500,
            "9" * 400,
            # 형식이 잘못된 값
            3.5,
            {"place": 1},
        ],
    )
    def test_unreadable_place_falls_back_to_district(self, written):
        location = geocode([make_row("1", "경기도 수원시", written)])["1"]

        assert (location.level, location.label) == (Level.DISTRICT, "수원시")

    @pytest.mark.parametrize("written", ["효원로" + "9" * 30, "매탄동 " + "9" * 30])
    def test_huge_number(self, written):
        assert "1" in geocode([make_row("1", "경기도 수원시", written)])

    @pytest.mark.parametrize(
        "organization", [None, "", "새나라도 새이름시", "서울특별시", 123]
    )
    def test_unknown_district_is_left_out_with_warning(self, caplog, organization):
        rows = [
            make_row("1", organization, "모르는 곳"),
            make_row("2", "경기도", "수원시"),
        ]

        locations = geocode(rows)

        assert [*locations] == ["2"]
        assert "1 공고를 제외합니다" in caplog.text

    def test_missing_fields(self, caplog):
        assert geocode([{}, {"desertionNo": "1"}]) == {}
        assert caplog.text.count("제외합니다") == 2


@pytest.mark.usefixtures("loaded_reference")
class TestUnexpectedError:
    ROWS = (
        make_row("1", "경기도 수원시", "오류를 내는 문구"),
        make_row("2", "경기도 수원시", "장안구"),
    )

    def test_place_is_ignored_and_other_notices_continue(self, monkeypatch, caplog):
        def fail_on_first(reference, organization, written):
            if "오류" in written:
                raise ValueError("가상의 오류")
            return locate(reference, organization, written)

        monkeypatch.setattr(geocode_module, "locate", fail_on_first)
        locations = geocode(self.ROWS)

        assert locations["1"].level == Level.DISTRICT
        assert locations["2"].label == "장안구"
        assert "1 공고의 위치를 찾다가 오류가 났습니다" in caplog.text

    def test_notice_is_left_out_when_nothing_works(self, monkeypatch, caplog):
        def always_fail(reference, organization, written):
            raise ValueError("가상의 오류")

        monkeypatch.setattr(geocode_module, "locate", always_fail)

        assert geocode(self.ROWS) == {}
        assert caplog.text.count("제외합니다") == 2


@pytest.mark.parametrize(
    ("organization", "written", "position"),
    [
        # 시청, 구청의 도로명주소와, 이름을 줄여 적은 청사
        ("부산광역시 연제구", "중앙대로 1001 정문", (129.0750, 35.1798)),
        ("제주특별자치도 제주시", "광양9길 10 화단", (126.5312, 33.4996)),
        ("경기도 안양시", "시청에서 인계받음", (126.9568, 37.3943)),
        ("울산광역시 남구", "구청 당직실로 인계", (129.3300, 35.5430)),
        # 역의 이름에 든 '부산'은 앞에 적은 시·도가 아니다
        ("부산광역시 동구", "부산역 앞 벤치", (129.0415, 35.1151)),
        ("대전광역시 동구", "대전역 뒤 화단", (127.4342, 36.3324)),
    ],
)
def test_finds_public_places(reference, organization, written, position):
    location = locate(reference, organization, written)

    x, y = np.array(location.position).reshape(2, 1)
    assert distance_km(x, y, position)[0] < 0.5


def test_tunnel_is_found_from_both_sides(reference):
    from_changwon = locate(reference, "경상남도 창원시 성산구", "장복터널 근처 갓길")
    from_jinhae = locate(reference, "경상남도 창원시 진해구", "장복터널 근처 갓길")

    assert from_changwon.label == from_jinhae.label == "장복터널"
    assert from_changwon.position == pytest.approx(from_jinhae.position, abs=0.001)


@pytest.mark.parametrize(
    ("organization", "written", "province", "district"),
    [
        # 예전 이름으로 적힌 시·도
        ("강원도 춘천시", "", "강원특별자치도", "춘천시"),
        ("전라북도 전주시 완산구", "", "전북특별자치도", "전주시완산구"),
        ("전라남도 여수시", "", "전남광주통합특별시", "여수시"),
        ("광주광역시 북구", "", "전남광주통합특별시", "북구"),
        # 다른 시·도로 옮기거나 승격된 시군구
        ("경상북도 군위군", "", "대구광역시", "군위군"),
        ("충청북도 청원군", "", "충청북도", "청주시청원구"),
        # 기준 데이터보다 나중에 생긴 이름
        ("대구경북통합특별시 군위군", "", "대구광역시", "군위군"),
        ("새나라도 여주시", "", "경기도", "여주시"),
        # 나뉘어 없어진 구는 발견 장소의 지명으로 찾는다
        ("인천광역시 서구", "가정동 빈터", "인천광역시", "서해구"),
        # 관할이 비어 있으면 발견 장소를 본다
        ("", "경기 양평군 양평읍", "경기도", "양평군"),
    ],
)
def test_reorganized_districts(reference, organization, written, province, district):
    place = read_place(reference, organization, written)

    found = reference.districts[place.districts[0]]
    assert (found.province, found.name) == (province, district)


@pytest.mark.parametrize(
    ("organization", "exit_code", "message"),
    [
        ("경기도 안양시", 0, "안양시청 (시설·상호)"),
        ("새나라도 새이름시", 1, "관할 시군구를 알 수 없습니다."),
    ],
)
def test_command_line_explains_one_place(organization, exit_code, message):
    result = subprocess.run(
        [sys.executable, "-m", "pipeline.geocode", organization, "시청에서 인계받음"],
        cwd=MAP_DIRECTORY,
        capture_output=True,
        encoding="utf-8",
        check=False,
    )

    assert result.returncode == exit_code
    assert message in result.stdout + result.stderr


class TestReferenceFiles:
    def test_sizes(self):
        sizes = [path.stat().st_size for path in REFERENCE_DIRECTORY.iterdir()]

        assert max(sizes) < MAX_FILE_SIZE
        assert sum(sizes) < MAX_TOTAL_SIZE

    @pytest.mark.parametrize("table_name", POINT_TABLES)
    def test_names_are_sorted_and_hold_no_phone_number(self, table_name):
        path = REFERENCE_DIRECTORY / f"{table_name}.parquet"
        table = pq.read_table(path, columns=["district", "name"])
        districts, names = (column.to_pylist() for column in table.columns)
        keys = [*zip(districts, names, strict=True)]

        assert keys == sorted(set(keys))
        is_phone_number = pc.match_substring_regex(table["name"], PHONE_NUMBER)
        assert not pc.any(is_phone_number).as_py()

    def test_towns_belong_to_districts(self, reference):
        town_districts = {code // TOWNS_PER_DISTRICT for code in reference.towns}

        assert town_districts == set(reference.districts)

    def test_town_centers_are_inside_borders(self, reference):
        outside = [
            town.name
            for town in reference.towns.values()
            if not town.border.is_near(town.position, margin_km=0)
        ]

        assert outside == []
