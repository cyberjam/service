"""지명 파일을 만드는 과정을 가상의 작은 지역으로 확인한다.

무거운 패키지는 tools/requirements.txt 에만 있으므로 설치하지 않은 곳에서는 건너뛴다.
"""

import json
from pathlib import Path

import pytest

gpd = pytest.importorskip("geopandas")
pytest.importorskip("duckdb")

import pandas as pd
import shapely

from tools.place_names import make_near_labels
from tools.place_names.__main__ import build
from tools.place_names.regions import assign_regions, name_regions
from tools.sources import OvertureLayer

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


class FakeSources:
    """내려받는 대신 가상의 경계와 지점을 돌려준다."""

    def __init__(self) -> None:
        infrastructure = [("홍대입구", "subway_station", 126.95, 37.55)]
        divisions = [
            ("서교동", "microhood", 126.92, 37.52),
            ("10통", "neighborhood", 126.93, 37.53),
        ]
        places = [("가상상점", "cafe", x + 0.05, y + 0.05) for x, y in TOWNS.values()]
        self._boundaries = {
            "sido": merge_boundaries(["sidonm"]),
            "sgg": merge_boundaries(["sidonm", "sggnm"]),
            "emd": make_town_boundaries(),
        }
        self._layers = {
            "infrastructure": infrastructure,
            "divisions": divisions,
            "places": places,
        }

    def read_boundaries(self, level: str) -> gpd.GeoDataFrame:
        return self._boundaries[level]

    def read_layer(self, layer: OvertureLayer) -> pd.DataFrame:
        columns = ["name", "category", "x", "y"]
        return pd.DataFrame(self._layers[layer.name], columns=columns)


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


def test_points_get_their_regions_and_foreign_points_are_dropped():
    points = pd.DataFrame(
        {"name": ["안", "밖"], "x": [126.95, 129.5], "y": [37.25, 34.2]}
    )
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


def test_near_labels_are_stations_and_villages():
    assert make_near_labels(FakeSources()) == [
        ["홍대입구역", 126.95, 37.55, 3],
        ["서교동", 126.92, 37.52, 4],
    ]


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
    with pytest.raises(FileNotFoundError, match="base_map_tiles"):
        build(FakeSources(), tmp_path)
