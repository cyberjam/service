"""지명을 고르고 위치를 정하는 규칙을 가상의 작은 지역으로 확인한다.

무거운 패키지는 tools/requirements.txt 에만 있으므로 설치하지 않은 곳에서는 건너뛴다.
"""

import json
from pathlib import Path

import pytest

gpd = pytest.importorskip("geopandas")
pytest.importorskip("duckdb")

import numpy as np
import pandas as pd
import shapely

from tools.place_names import collect_near_labels
from tools.place_names.__main__ import build
from tools.place_names.labels import find_bundle, select_villages
from tools.place_names.places import find_town_centers, list_villages, locate_towns
from tools.place_names.points import merge_stations, to_station_name
from tools.place_names.positions import round_position
from tools.place_names.regions import (
    Region,
    assign_regions,
    find_label_position,
    group_districts,
    name_regions,
    to_radius_km,
)
from tools.place_names.shops import MIN_SHOPS, Shops
from tools.sources import Layer

TOWN_SIDE = 0.1
NAME_COLUMNS = ["sidonm", "sggnm", "emdnm"]
# 읍·면·동의 이름과 남서쪽 모서리의 위치
TOWNS = {
    ("서울특별시", "마포구", "연남동"): (126.9, 37.5),
    ("서울특별시", "마포구", "망원1동"): (127.0, 37.5),
    ("경기도", "수원시장안구", "파장동"): (126.9, 37.2),
    ("경기도", "수원시영통구", "매탄1동"): (127.0, 37.2),
    ("전남광주통합특별시", "동구", "충장동"): (126.9, 35.1),
    ("전남광주통합특별시", "서구", "상무1동"): (126.8, 35.1),
    ("전남광주통합특별시", "남구", "봉선1동"): (126.8, 35.0),
    ("전남광주통합특별시", "북구", "중흥1동"): (126.9, 35.2),
    ("전남광주통합특별시", "광산구", "송정1동"): (126.7, 35.1),
}


def make_town_boundaries() -> gpd.GeoDataFrame:
    """읍·면·동마다 정사각형 하나인 경계."""
    shapes = [
        shapely.box(x, y, x + TOWN_SIDE, y + TOWN_SIDE) for x, y in TOWNS.values()
    ]
    names = pd.DataFrame(TOWNS.keys(), columns=NAME_COLUMNS)
    return gpd.GeoDataFrame(names, geometry=shapes, crs="EPSG:4326")


def merge_boundaries(columns: list[str]) -> gpd.GeoDataFrame:
    """상위 행정구역의 경계. 이름은 그 단계까지만 남긴다."""
    towns = make_town_boundaries()[[*columns, "geometry"]]
    return towns.dissolve(by=columns, as_index=False, sort=False)


def make_points(rows: list[tuple], columns: str) -> pd.DataFrame:
    """columns 는 띄어 쓴 열 이름이다."""
    return pd.DataFrame(rows, columns=columns.split())


class FakeSources:
    """내려받는 대신 가상의 경계와 지점을 돌려준다."""

    def __init__(self) -> None:
        shops = [(x + 0.05, y + 0.05) for x, y in TOWNS.values()]
        villages = [
            ("서교동", "microhood", 126.92, 37.52),
            ("10통", "neighborhood", 126.93, 37.53),
        ]
        self._boundaries = {
            "sido": merge_boundaries(["sidonm"]),
            "sgg": merge_boundaries(["sidonm", "sggnm"]),
            "emd": make_town_boundaries(),
        }
        self._layers = {
            "stations": make_points([("홍대입구", 126.95, 37.55)], "name x y"),
            "divisions": make_points(villages, "name category x y"),
            "shops": make_points(shops, "x y"),
        }

    def read_boundaries(self, level: str) -> gpd.GeoDataFrame:
        return self._boundaries[level]

    def read_layer(self, layer: Layer) -> pd.DataFrame:
        return self._layers[layer.name]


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


@pytest.mark.parametrize(
    ("level", "expected"),
    [
        ("sido", "경기"),
        ("sgg", "경기 수원시 장안구"),
        ("emd", "경기 수원시 장안구 파장동"),
    ],
)
def test_full_names_start_from_the_short_province(level, expected):
    assert expected in [*name_regions(FakeSources().read_boundaries(level))]


def test_unknown_province_is_reported():
    boundaries = pd.DataFrame({"sidonm": ["서울특별시", "한양통합특별시"]})
    with pytest.raises(ValueError, match="한양통합특별시"):
        name_regions(boundaries)


def test_label_is_placed_on_the_largest_land():
    mainland, island = shapely.box(0, 0, 2, 2), shapely.box(5, 5, 6, 6)
    assert find_label_position(shapely.MultiPolygon([island, mainland])) == (1, 1)


def test_label_stays_inside_a_curved_region():
    bay = shapely.box(0, 0, 3, 3) - shapely.box(1, 1, 3, 2)
    assert not bay.contains(bay.centroid)
    assert bay.contains(shapely.Point(find_label_position(bay)))


def test_radius_is_that_of_a_circle_with_the_same_area():
    assert to_radius_km(np.pi * 2500**2) == 2.5


def test_points_get_their_regions_and_foreign_points_are_dropped():
    points = make_points([("안", 126.95, 37.25), ("밖", 129.5, 34.2)], "name x y")
    located = assign_regions(points, make_town_boundaries())
    assert located.to_dict("records") == [
        {
            "name": "안",
            "x": 126.95,
            "y": 37.25,
            "town": "경기 수원시 장안구 파장동",
            "district": "경기 수원시 장안구",
        }
    ]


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


def test_points_of_one_station_are_merged():
    points = make_points(
        [
            ("서울 마포구", "공덕", 126.0, 37.0),
            ("서울 마포구", "공덕", 127.0, 38.0),
            ("서울 용산구", "공덕", 128.0, 37.0),
            ("서울 마포구", "공덕 구내", 129.0, 37.0),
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


def test_bundle_is_named_after_the_tile_that_covers_it():
    assert find_bundle((126.978, 37.5665)) == "218_99"
    assert find_bundle((129.0756, 35.1796)) == "219_101"


def test_near_labels_are_grouped_by_bundle():
    assert collect_near_labels(FakeSources()) == {
        "218_99": [["홍대입구역", 126.95, 37.55, 3], ["서교동", 126.92, 37.52, 4]]
    }


@pytest.fixture
def output(tmp_path: Path) -> Path:
    """상세 타일이 준비된 결과 폴더."""
    (tmp_path / "near").mkdir()
    for bundle in ("218_99", "218_101"):
        (tmp_path / "near" / f"{bundle}.json").write_text("{}")
    return tmp_path


def read_output(path: Path) -> list | dict:
    return json.loads(path.read_text(encoding="utf-8"))


def test_town_labels_point_to_their_district(output):
    build(FakeSources(), output)
    districts = read_output(output / "regions.json")["districts"]
    labels = read_output(output / "labels.json")
    assert labels[0] == ["서울", 127.0, 37.55, 0]
    assert ["장안구", 126.95, 37.25, 1] in labels
    town_districts = {
        label[0]: districts[label[4]] for label in labels if label[3] == 2
    }
    assert town_districts["파장동"] == "경기 수원시 장안구"
    assert town_districts["송정1동"] == "전남광주 광산구"


def test_places_are_written_in_the_documented_format(output):
    build(FakeSources(), output)
    places = {place[0]: place[1:] for place in read_output(output / "places.json")}
    assert places["경기 수원시 장안구"] == [126.95, 37.25, "g", 5.6, 1]
    assert places["경기 수원시"] == [127.0, 37.25, "g", 7.9, 0]
    assert places["경기 수원시 장안구 파장동"] == [126.95, 37.25, "e", 5.6, 1]
    assert places["서울 마포구 서교동"] == [126.92, 37.52, "d", 0, 0]
    assert places["서울 마포구 홍대입구역"] == [126.95, 37.55, "s", 0, 1]
    assert "경기" not in places


def test_region_index_lists_the_tile_bundles(output):
    build(FakeSources(), output)
    bundles = read_output(output / "regions.json")["nearTiles"]
    assert bundles == ["218_101", "218_99"]


def test_reorganized_districts_are_reported(output, capsys):
    build(FakeSources(), output)
    report = capsys.readouterr().out
    assert "없어진 시·군·구: 없음\n새로 생긴 시·군·구: 없음\n" in report
    former = {"districts": ["서울 마포구", "서울 은평구"], "nearTiles": []}
    (output / "regions.json").write_text(json.dumps(former), encoding="utf-8")
    build(FakeSources(), output)
    report = capsys.readouterr().out
    assert "없어진 시·군·구: 서울 은평구\n" in report
    assert "새로 생긴 시·군·구: 경기 수원시 장안구, 경기 수원시 영통구," in report


def test_tiles_must_be_made_first(tmp_path):
    with pytest.raises(FileNotFoundError, match="타일"):
        build(FakeSources(), tmp_path)
