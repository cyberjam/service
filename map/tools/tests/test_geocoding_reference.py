"""기준 데이터를 만드는 과정을 가상의 작은 지역으로 확인한다. 지명과 상호는 모두 지어낸 것이다.

무거운 패키지는 tools/requirements.txt 에만 있으므로 설치하지 않은 곳에서는 건너뛴다.
"""

import pytest

gpd = pytest.importorskip("geopandas")
pytest.importorskip("duckdb")

import pandas as pd
import shapely

from pipeline.geocoding.locate import locate
from pipeline.geocoding.location import Level
from pipeline.geocoding.reference import Reference
from tools.geocoding_reference.__main__ import build
from tools.geocoding_reference.facilities import (
    keep_searchable,
    settle_offices,
    spread_landmarks,
)
from tools.sources import Layer, Sources

DALBIT, BYEOLBIT = 99111, 99113
TOWN_SIDE = 0.1
LATITUDE = 37.05


def make_regions(columns: dict[str, list]) -> gpd.GeoDataFrame:
    """서쪽부터 한 변이 0.1도인 정사각형을 늘어놓는다."""
    count = len(next(iter(columns.values())))
    corners = [127.0 + TOWN_SIDE * index for index in range(count)]
    squares = [
        shapely.box(west, 37.0, west + TOWN_SIDE, 37.0 + TOWN_SIDE) for west in corners
    ]
    return gpd.GeoDataFrame(
        columns | {"area": [1e8] * count}, geometry=squares, crs="EPSG:4326"
    )


@pytest.fixture
def districts() -> gpd.GeoDataFrame:
    names = ["해솔시달빛구", "해솔시별빛구"]
    return make_regions(
        {"code": [DALBIT, BYEOLBIT], "name": names, "province": ["경기도"] * 2}
    )


def make_facilities(spots: list[tuple[str, float]]) -> pd.DataFrame:
    facilities = pd.DataFrame(spots, columns=["name", "x"])
    return facilities.assign(y=LATITUDE, district=DALBIT, category=None)


def test_office_is_where_related_places_gather(districts):
    spots = [
        ("해솔시청", 127.09),
        ("해솔시청소년수련관", 127.0901),
        ("해솔시청", 127.03),
        ("해솔시청앞정류장", 127.031),
        ("해솔시청구내식당", 127.0302),
    ]

    settled = settle_offices(make_facilities(spots), districts)

    offices = settled[settled["name"] == "해솔시청"]
    # 시청은 그 시의 모든 구에서 찾는다
    assert offices["district"].tolist() == [DALBIT, BYEOLBIT]
    assert offices["x"].tolist() == [127.03, 127.03]


def test_office_without_enough_evidence_is_left_as_it_is(districts):
    facilities = make_facilities([("해솔시청", 127.09), ("해솔시청", 127.03)])

    settled = settle_offices(facilities, districts)

    assert settled["x"].tolist() == [127.09, 127.03]


def test_tunnel_is_found_from_neighboring_district(districts):
    landmarks = make_facilities(
        [("가상터널", 127.095), ("안쪽터널", 127.02), ("가상고개", 127.095)]
    )

    spread = spread_landmarks(landmarks, districts)

    assert spread.groupby("name")["district"].agg(sorted).to_dict() == {
        "가상고개": [DALBIT],
        "가상터널": [DALBIT, BYEOLBIT],
        "안쪽터널": [DALBIT],
    }


@pytest.mark.parametrize(
    ("name", "is_kept"),
    [
        ("가상아파트", True),
        ("해솔시청", True),
        ("GS25", True),
        ("새벽1동주민", True),
        # 읍면동이나 마을의 이름, 여러 곳에 있는 이름, 한글이 없는 이름
        ("새벽동", False),
        ("솔잎마을", False),
        ("근린공원", False),
        ("VirtualCafe", False),
        # 전화번호가 든 이름
        ("가상상회0000000", False),
        ("가상상회000-0000-0000", False),
    ],
)
def test_only_searchable_names_are_kept(name, is_kept):
    villages = pd.DataFrame({"district": [DALBIT], "name": ["솔잎마을"]})
    towns = pd.DataFrame({"code": [99111001], "name": ["새벽1동"]})

    kept = keep_searchable(make_facilities([(name, 127.05)]), villages, towns)

    assert len(kept) == is_kept


class SampleSources(Sources):
    """내려받지 않고, 원자료와 열이 같은 가상의 자료를 돌려준다."""

    def read_boundaries(self, level: str) -> gpd.GeoDataFrame:
        """읍면동은 구마다 하나씩이다."""
        codes, names = {
            "emd": (["9911100100", "9911300100"], ["새벽동", "아침동"]),
            "sgg": (["99111", "99113"], ["해솔시달빛구", "해솔시별빛구"]),
        }[level]
        return make_regions(
            {f"{level}cd": codes, f"{level}nm": names, "sidonm": ["경기도"] * 2}
        )

    def read_layer(self, layer: Layer) -> pd.DataFrame:
        """종류마다 지점이 한두 곳씩 있다."""
        line = shapely.LineString([(127.01, LATITUDE), (127.03, LATITUDE)])
        spot = {"category": None, "x": 127.15, "y": LATITUDE}
        shop = spot | {"x": 127.02}
        rows = {
            "divisions": [spot | {"name": "솔잎 마을"}],
            "infrastructure": [spot | {"name": "가상 대교"}],
            "land_uses": [spot | {"name": "가상 공원"}],
            "roads": [{"name": "은하로", "line": shapely.to_wkb(line)}],
            "places": [
                shop | {"name": "가상 아파트", "address": "해솔시 은하로 12"},
                shop | {"name": "가상 상회", "address": "해솔시 새벽동 34-5"},
            ],
        }
        return pd.DataFrame(rows[layer.name])


@pytest.fixture(scope="module")
def built_reference(tmp_path_factory) -> Reference:
    directory = tmp_path_factory.mktemp("ref")
    build(SampleSources(directory), directory)
    return Reference(directory)


@pytest.mark.parametrize(
    ("written", "level", "label"),
    [
        ("은하로 12", Level.ADDRESS, "은하로 12"),
        ("새벽동 34", Level.LOT, "새벽동 34"),
        ("은하로", Level.ROAD, "은하로"),
        ("가상아파트", Level.FACILITY, "가상아파트"),
        ("가상대교", Level.FACILITY, "가상대교"),
        ("솔잎마을", Level.VILLAGE, "솔잎마을"),
        ("아침동", Level.TOWN, "아침동"),
        ("모르는 곳", Level.DISTRICT, "해솔시"),
    ],
)
def test_built_files_can_be_searched(built_reference, written, level, label):
    location = locate(built_reference, "경기도 해솔시", written)

    assert (location.level, location.label) == (level, label)
