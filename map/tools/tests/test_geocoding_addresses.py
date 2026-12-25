"""상호의 주소를 읽고 위치가 틀린 것을 골라내는 규칙을 확인한다. 주소는 모두 지어낸 것이다.

무거운 패키지는 tools/requirements.txt 에만 있으므로 설치하지 않은 곳에서는 건너뛴다.
"""

import pytest

pytest.importorskip("pandas")

import pandas as pd

from pipeline.geocoding.reference import UNKNOWN_TOWN
from tools.geocoding_reference.addresses import (
    MIN_PILE_SIZE,
    drop_piles,
    find_new_villages,
    parse_lots,
    parse_road_addresses,
)
from tools.geocoding_reference.misplaced import (
    find_misplaced_addresses,
    find_misplaced_lots,
)

DISTRICT, TOWN, OTHER_TOWN = 99111, 99111001, 99111002
CITIES = pd.Series({DISTRICT: "경기도 해솔시"})
ROAD_X = [127.010, 127.012, 127.014, 127.016, 127.018, 127.020]
# 이 위도에서 경도 0.01도는 약 0.9km다
LATITUDE = 37.05


def make_places(address: str | None) -> pd.DataFrame:
    place = {
        "name": "가상상점",
        "address": address,
        "x": 127.01,
        "y": LATITUDE,
        "town": TOWN,
        "district": DISTRICT,
    }
    return pd.DataFrame([place])


def make_addresses(numbers: list[int], x: list[float], **columns) -> pd.DataFrame:
    """한 도로나 동·리에 있는 주소들."""
    values = {
        "name": "은하로",
        "number": numbers,
        "x": x,
        "y": LATITUDE,
        "town": TOWN,
        "district": DISTRICT,
        "place_name": [f"가상상점{index}" for index in range(len(numbers))],
    }
    return pd.DataFrame(values | columns)


def make_road(name: str) -> pd.DataFrame:
    return pd.DataFrame(
        {"district": DISTRICT, "name": name, "x": ROAD_X, "y": LATITUDE, "length": 200}
    )


def list_names_and_numbers(addresses: pd.DataFrame) -> list[tuple[str, int]]:
    return [*zip(addresses["name"], addresses["number"], strict=True)]


@pytest.mark.parametrize(
    ("address", "expected"),
    [
        ("경기 해솔시 달빛구 은하로 12, 2층", ("은하로", 12)),
        ("은하로12번길 5-3", ("은하로12번길", 5)),
        ("은하로12가길 9", ("은하로12가길", 9)),
    ],
)
def test_reads_road_address(address, expected):
    found = parse_road_addresses(make_places(address))

    assert list_names_and_numbers(found) == [expected]


@pytest.mark.parametrize(
    "address",
    [
        # '128번길'의 앞부분을 건물번호 12로 읽지 않는다
        "은하로128번길",
        "은하로 12 번길 7",
        # 앞의 도로 이름을 잃은 번길은 다른 도로의 번길과 구별되지 않는다
        "3번길 5",
        "새벽동 12-3",
        None,
    ],
)
def test_ignores_address_without_building_number(address):
    assert parse_road_addresses(make_places(address)).empty


@pytest.mark.parametrize(
    ("address", "expected"),
    [
        ("해솔시 노을읍 솔잎리 산 12-3", [("솔잎리", 12)]),
        ("새벽동 123번지", [("새벽동", 123)]),
        ("새벽동 101동 2호", []),
        ("은하로 12", []),
    ],
)
def test_reads_lot(address, expected):
    found = parse_lots(make_places(address))

    assert list_names_and_numbers(found) == expected


def test_drops_pile_of_different_addresses():
    pile = make_addresses([*range(MIN_PILE_SIZE)], [127.05] * MIN_PILE_SIZE)
    same_address = make_addresses([77] * MIN_PILE_SIZE, [127.06] * MIN_PILE_SIZE)

    kept, _ = drop_piles([same_address, pile])

    assert set(kept["number"]) == {77}
    assert drop_piles([same_address, pile])[1].empty


def test_village_missing_from_source_is_placed_by_lots():
    x = [127.01, 127.02, 127.02, 127.03]
    unknown = make_addresses([1, 2, 3, 4], x, name="새동")
    known = make_addresses([1, 2, 3, 4], x, name="헌동")
    too_few = make_addresses([1, 2], [127.06] * 2, name="빈동")
    divisions = pd.DataFrame({"district": [DISTRICT], "name": ["헌동"]})

    villages = find_new_villages(pd.concat([unknown, known, too_few]), divisions)

    assert villages[["name", "x", "town"]].to_numpy().tolist() == [
        ["새동", 127.02, UNKNOWN_TOWN]
    ]


def find_wrong_numbers(addresses: pd.DataFrame, road: str = "은하로") -> list[int]:
    is_wrong = find_misplaced_addresses(addresses, make_road(road), CITIES)
    return addresses["number"][is_wrong].tolist()


class TestMisplacedAddresses:
    def test_far_from_road_and_neighbors(self):
        # 10번만 도로에서 약 3km 떨어져 있다
        x = [127.010, 127.050, 127.012, 127.013, 127.014, 127.015]

        assert find_wrong_numbers(make_addresses([2, 10, 20, 30, 40, 50], x)) == [10]

    def test_campus_far_from_road_is_kept(self):
        # 이름이 다른 상호 두 곳이 같은 번호로 함께 떨어져 있으면 넓은 단지다
        x = [127.010, 127.050, 127.051, 127.012, 127.013, 127.014, 127.015]

        assert find_wrong_numbers(make_addresses([2, 10, 10, 20, 30, 40, 50], x)) == []

    def test_long_segment_covers_half_its_length(self):
        # 구간의 중간 지점에서 약 1.8km 떨어져 있지만 구간의 길이가 4km다
        road = make_road("은하로").head(1).assign(x=127.02, length=4000)
        address = make_addresses([5], [127.04])

        assert not find_misplaced_addresses(address, road, CITIES).any()

    def test_side_street_must_touch_parent_road(self):
        # 번길의 선은 자료에 없다. 7번은 갈라져 나온 도로에서 약 3km 떨어져 있다
        near = make_addresses([5], [127.015], name="은하로30번길")
        far = make_addresses([7], [127.050], name="은하로40번길")

        assert find_wrong_numbers(pd.concat([near, far], ignore_index=True)) == [7]

    def test_road_without_line_is_judged_by_neighbors(self):
        x = [127.010, 127.080, 127.012, 127.013, 127.014, 127.015]
        addresses = make_addresses([2, 10, 20, 30, 40, 50], x)

        assert find_wrong_numbers(addresses, road="바람길") == [10]


@pytest.mark.parametrize(
    ("town_name", "expected"), [("노을동", [6]), ("솔잎1동", []), ("솔잎동", [])]
)
def test_lot_far_from_others_is_wrong_unless_it_is_at_home(town_name, expected):
    x = [127.01, 127.011, 127.012, 127.013, 127.014, 127.19]
    towns = [*[TOWN] * 5, OTHER_TOWN]
    lots = make_addresses([1, 2, 3, 4, 5, 6], x, name="솔잎동", town=towns)
    town_names = pd.DataFrame({"code": towns[-2:], "name": ["새벽동", town_name]})
    divisions = pd.DataFrame(
        {"name": ["솔잎동"], "x": [127.012], "y": [LATITUDE], "town": [TOWN]}
    ).assign(district=DISTRICT)

    is_wrong = find_misplaced_lots(lots, divisions, town_names)

    assert lots["number"][is_wrong].tolist() == expected
