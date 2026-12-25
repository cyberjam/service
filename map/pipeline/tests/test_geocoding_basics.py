"""이름 비교와 거리 계산을 확인한다. 이름은 모두 지어낸 것이다."""

import numpy as np
import pytest

from pipeline.geocoding.names import may_be_facility, normalize, shorten_town_name
from pipeline.geocoding.points import Points, distance_km
from pipeline.geocoding.regions import Border


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("달맞이공원", True),
        ("견본역", True),
        ("GS25", True),
        ("근린공원", False),
        ("견본길", False),
        ("견본", False),
        ("12번출구", False),
        ("가" * 23, False),
    ],
)
def test_facility_names(name, expected):
    assert may_be_facility(name) is expected


def test_names_are_compared_without_spaces_and_symbols():
    assert normalize(" 견본 (제2) 아파트·상가, ") == "견본제2아파트상가"
    assert shorten_town_name("견본제2동") == {"견본동", "견본2동"}
    assert shorten_town_name("견본1.2동") == {"견본동"}
    assert shorten_town_name("견본동") == set()


def test_distance_in_kilometers():
    x, y = np.array([127.0, 127.0, 128.0]), np.array([37.0, 38.0, 37.0])

    distances = distance_km(x, y, (127.0, 37.0))

    assert distances == pytest.approx([0, 111, 89], abs=0.5)


def test_center_ignores_few_distant_points_of_same_name():
    x = np.array([127.0, 127.001, 127.002, 127.001, 127.001, 128.0])
    gathered = Points({"x": x, "y": np.full(6, 37.0)})
    scattered = Points({"x": np.array([127.0, 128.0]), "y": np.full(2, 37.0)})

    assert gathered.center(limit_km=1) == (127.001, 37.0)
    assert scattered.center(limit_km=1) is None


@pytest.mark.parametrize(
    ("position", "is_near"),
    [
        ((0.5, 0.5), True),
        # 두 땅의 사이와, 경계에서 1km 안팎(0.01도)
        ((1.5, 0.5), False),
        ((2.5, 0.5), True),
        ((1.009, 0.5), True),
        ((1.011, 0.5), False),
        ((1.009, 1.009), False),
    ],
)
def test_border_of_two_islands(position, is_near):
    first_island = [(0, 0), (1, 0), (1, 1), (0, 1)]
    second_island = [(2, 0), (3, 0), (3, 1), (2, 1)]
    border = Border(np.array([*first_island, *second_island], float), [4, 4])

    assert border.is_near(position, margin_km=1) is is_near
