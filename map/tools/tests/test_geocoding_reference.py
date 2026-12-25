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
    find_office,
    keep_searchable,
    settle_offices,
    spread_landmarks,
)
from tools.sources import OvertureLayer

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


@pytest.mark.parametrize(("count", "expected"), [(2, None), (3, (127.03, LATITUDE))])
def test_office_missing_from_source_needs_more_evidence(count, expected):
    mentions = make_facilities([("해솔시청앞", 127.03)] * count)

    assert find_office(mentions, exact=mentions[:0]) == expected


def test_office_with_an_equal_rival_is_not_decided():
    mentions = make_facilities([("해솔시청", 127.03), ("해솔시청", 127.09)] * 2)

    assert find_office(mentions, exact=mentions) is None


@pytest.mark.parametrize(
    ("office_x", "stops_x", "expected"),
    [
        (127.039, [127.03, 127.0302], 127.039),
        # 주변에 청사 이름이 든 지점이 적거나, 가장 많이 모인 곳에서 1km 넘게 떨어져 있다
        (127.039, [127.03, 127.0301, 127.0302], 127.0301),
        (127.09, [127.0901, 127.03, 127.0301, 127.0302], 127.0301),
    ],
)
def test_public_office_near_the_crowd_is_preferred(office_x, stops_x, expected):
    offices = make_facilities([("해솔시청", x) for x in [office_x, *stops_x]])
    offices["category"] = ["government_office"] + ["bus_stop"] * len(stops_x)

    assert find_office(offices, exact=offices) == (expected, LATITUDE)


def test_annex_is_not_taken_for_the_office():
    # 이름이 꼭 같은 지점이 없으면 관공서로 분류된 별관도 정류장과 똑같이 센다
    mentions = make_facilities(
        [("해솔시청앞", 127.03), ("해솔시청옆", 127.0302), ("해솔시청별관", 127.034)]
    )
    mentions["category"] = ["bus_stop", "bus_stop", "government_office"]

    assert find_office(mentions, exact=mentions[:0]) == (127.0302, LATITUDE)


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


class SampleSources:
    """내려받는 대신, 원자료와 열이 같은 가상의 자료를 돌려준다."""

    def read_boundaries(self, level: str) -> gpd.GeoDataFrame:
        """읍면동은 구마다 하나씩이다."""
        codes, names = {
            "emd": (["9911100100", "9911300100"], ["새벽동", "아침동"]),
            "sgg": (["99111", "99113"], ["해솔시달빛구", "해솔시별빛구"]),
        }[level]
        return make_regions(
            {f"{level}cd": codes, f"{level}nm": names, "sidonm": ["경기도"] * 2}
        )

    def read_layer(self, layer: OvertureLayer) -> pd.DataFrame:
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
    build(SampleSources(), directory)
    return Reference(directory)


@pytest.mark.parametrize(
    ("written", "expected"),
    [
        ("은하로 12", (Level.ADDRESS, "은하로 12")),
        ("새벽동 34", (Level.LOT, "새벽동 34")),
        ("은하로", (Level.ROAD, "은하로")),
        ("가상아파트", (Level.FACILITY, "가상아파트")),
        ("가상대교", (Level.FACILITY, "가상대교")),
        ("솔잎마을", (Level.VILLAGE, "솔잎마을")),
        ("아침동", (Level.TOWN, "아침동")),
        ("모르는 곳", (Level.DISTRICT, "해솔시")),
    ],
)
def test_built_files_can_be_searched(built_reference, written, expected):
    location = locate(built_reference, "경기도 해솔시", written)

    assert (location.level, location.label) == expected


def test_town_is_placed_at_its_center(built_reference):
    assert built_reference.towns[99113001].position == pytest.approx((127.15, 37.05))
