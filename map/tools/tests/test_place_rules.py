"""지명을 고르고 위치를 정하는 규칙을 가상의 지점으로 확인한다.

무거운 패키지는 tools/requirements.txt 에만 있으므로 설치하지 않은 곳에서는 건너뛴다.
"""

import pytest

pytest.importorskip("geopandas")
pytest.importorskip("duckdb")

import numpy as np
import pandas as pd
import shapely

from tools.place_names.labels import select_villages
from tools.place_names.places import find_town_centers, list_villages, locate_towns
from tools.place_names.points import merge_stations, select_stations, to_station_name
from tools.place_names.positions import round_position
from tools.place_names.regions import (
    Region,
    find_label_position,
    group_districts,
    to_radius_km,
)
from tools.place_names.shops import MIN_SHOPS, Shops


def make_points(rows: list[tuple], columns: str) -> pd.DataFrame:
    """columns 는 띄어 쓴 열 이름이다."""
    return pd.DataFrame(rows, columns=columns.split())


def make_shops(positions: list[tuple]) -> Shops:
    """모두 연남동에 있는 상호."""
    points = make_points(positions, "x y")
    return Shops(points.assign(district="서울 마포구", town="서울 마포구 연남동"))


# 좌표는 구분하기 쉬운 가상의 값이다.
DIVISIONS = make_points(
    [
        ("서교동", "microhood", 1.0, 1.0, "서울 마포구 연남동"),
        ("서교동", "village", 2.0, 2.0, "서울 마포구 망원1동"),
        ("연남동", "microhood", 3.0, 3.0, "서울 마포구 연남동"),
        ("망원1동", "town", 4.0, 4.0, "서울 마포구 연남동"),
        ("양화나루", "hamlet", 5.0, 5.0, "서울 마포구 망원1동"),
        ("망원3리", "neighborhood", 6.0, 6.0, "서울 마포구 망원1동"),
        ("홍대입구역 앞 광장", "microhood", 7.0, 7.0, "서울 마포구 연남동"),
    ],
    "name category x y town",
).assign(district="서울 마포구")


def test_positions_are_rounded_half_up():
    assert round_position(127.65625, np.float64(36.69494)) == (127.6563, 36.6949)


def test_label_is_placed_on_the_largest_land():
    mainland, island = shapely.box(0, 0, 2, 2), shapely.box(5, 5, 6, 6)
    assert find_label_position(shapely.MultiPolygon([island, mainland])) == (1, 1)


def test_radius_is_that_of_a_circle_with_the_same_area():
    assert to_radius_km(np.pi * 2500**2) == 2.5


def test_districts_are_grouped_under_a_searchable_name():
    names = [
        "서울 종로구",
        "서울 마포구",
        "경기 수원시 장안구",
        "경기 수원시 영통구",
        "경기 광주시",
        "전남광주 순천시",
        *(f"전남광주 {name}" for name in ("동구", "서구", "남구", "북구", "광산구")),
    ]
    groups = group_districts([Region(name, (0, 0), 1) for name in names])
    assert {
        group: [district.name for district in districts]
        for group, districts in groups.items()
    } == {
        "서울": ["종로구", "마포구"],
        "경기 수원시": ["장안구", "영통구"],
        "전남광주 광주": ["동구", "서구", "남구", "북구", "광산구"],
    }


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("홍대입구", "홍대입구역"),
        ("서울역", "서울역"),
        ("신창(순천향대)", "신창역"),
        ("서울 숲", "서울숲역"),
    ],
)
def test_station_names_are_unified(name, expected):
    assert to_station_name(name) == expected


def test_only_stations_in_use_are_selected():
    facilities = make_points(
        [
            ("공덕", "subway_station"),
            ("신촌", "railway_station"),
            ("공덕역", "bus_stop"),
            ("화랑대 폐역", "railway_station"),
            ("신촌 구내", "railway_station"),
        ],
        "name category",
    )
    assert [*select_stations(facilities)["name"]] == ["공덕", "신촌"]


def test_points_of_one_station_are_merged():
    points = make_points(
        [
            ("서울 마포구", "공덕", 126.0, 37.0),
            ("서울 마포구", "공덕", 127.0, 38.0),
            ("서울 용산구", "공덕", 128.0, 37.0),
            ("서울 마포구", "공덕역", 130.0, 37.0),
        ],
        "district name x y",
    )
    stations = merge_stations(points)
    assert stations.to_numpy().tolist() == [
        ["서울 마포구", "공덕역", 126.5, 37.5],
        ["서울 용산구", "공덕역", 128.0, 37.0],
    ]


def test_center_follows_the_crowd_not_the_outlier():
    shops = make_shops([(126.9, 37.5)] * MIN_SHOPS + [(127.9, 38.5)])
    assert shops.center_of_town("서울 마포구 연남동") == (126.9, 37.5)
    assert shops.center_of_districts(["서울 마포구"]) == (126.9, 37.5)


def test_town_with_few_shops_has_no_center():
    shops = make_shops([(126.9, 37.5)] * (MIN_SHOPS - 1))
    assert shops.center_of_town("서울 마포구 연남동") is None
    assert shops.center_of_town("서울 마포구 망원1동") is None


def test_busyness_counts_shops_around_the_position():
    shops = make_shops([(126.905, 37.505)] * 31 + [(126.955, 37.505)])
    assert shops.busyness_at((126.905, 37.505)) == 5
    assert shops.busyness_at((126.915, 37.515)) == 5
    assert shops.busyness_at((127.5, 37.505)) == 0


def test_town_without_shops_uses_its_namesake_then_its_label():
    towns = [
        Region("서울 마포구 연남동", (1, 1), 0),
        Region("서울 마포구 망원1동", (2, 2), 0),
        Region("서울 마포구 상암동", (3, 3), 0),
    ]
    shops = make_shops([(126.9, 37.5)] * MIN_SHOPS)
    town_centers = {"서울 마포구 망원1동": (127.0, 37.6)}
    places = locate_towns(towns, shops, town_centers)
    assert [place.position for place in places] == [
        (126.9, 37.5),
        (127.0, 37.6),
        (3, 3),
    ]


def test_villages_are_searchable_unless_listed_as_towns():
    towns = [Region("서울 마포구 연남동", (0, 0), 0)]
    villages = list_villages(DIVISIONS, towns)
    assert [(village.full_name, village.position) for village in villages] == [
        ("서울 마포구 서교동", (1, 1)),
        ("서울 마포구 망원3리", (6, 6)),
    ]


def test_only_short_village_names_are_labeled():
    assert [*select_villages(DIVISIONS)["name"]] == ["서교동", "연남동", "양화나루"]


def test_town_center_must_be_inside_the_town():
    assert find_town_centers(DIVISIONS) == {"서울 마포구 연남동": (3, 3)}
