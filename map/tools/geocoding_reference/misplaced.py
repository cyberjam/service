"""위치가 틀린 주소를 골라낸다.

원자료에는 이전하기 전의 위치나 엉뚱한 위치에 찍힌 상호가 섞여 있다. 주소가 가리키는 도로나
동·리, 번호가 가까운 다른 주소와 견주어 혼자 멀리 떨어진 것을 찾는다.
"""

import re
from dataclasses import dataclass

import numpy as np
import pandas as pd

from pipeline.geocoding.names import shorten_town_name
from pipeline.geocoding.points import distance_km

SIDE_STREET = re.compile(r"(?P<parent>.+로)\d+번?[가-하]?길")

# 번호가 가까운 이웃 가운데 거리가 번호 차이와 맞는 비율이 이보다 낮으면 틀린 위치로 의심한다
MIN_AGREEMENT = 0.4
NEIGHBOR_COUNT = 5
# 건물번호는 도로를 따라 약 10m마다 1씩 커진다
KM_PER_NUMBER = 0.013
NEIGHBOR_SLACK_KM = 0.5

MAX_ROAD_GAP_KM = 0.5
# 견줄 이웃이 없는 주소는 도로선에서 더 멀어야 틀린 것으로 본다
MAX_LONELY_ROAD_GAP_KM = 1.5
MAX_PARENT_ROAD_GAP_KM = 1.0

# 같은 번호의 다른 상호가 이 안에 있으면 큰 단지로 보고 믿는다
TWIN_GAP_KM = 0.3
# 대학, 공항처럼 건물이 도로에서 떨어져 있는 단지
OFF_ROAD_TWIN_GAP_KM = 1.0
OFF_ROAD_KM = 0.2

# 동·리의 지번 점이 이보다 적으면 견줄 수 없다
MIN_LOT_COUNT = 4
MAX_LOT_GAP_KM = 3
USUAL_GAP_PERCENTILE = 75

METERS_PER_KM = 1000


@dataclass(frozen=True)
class RoadLine:
    """도로 구간들의 중간 지점과 길이(m)."""

    x: np.ndarray
    y: np.ndarray
    lengths: np.ndarray

    def distances(self, x: np.ndarray, y: np.ndarray) -> np.ndarray:
        """지점마다 도로까지의 거리(km). 구간의 절반 길이까지는 도로 위로 본다."""
        gaps = distance_km(self.x, self.y, (x[:, None], y[:, None]))
        half_lengths_km = self.lengths / 2 / METERS_PER_KM
        return np.maximum(gaps - half_lengths_km, 0).min(axis=1)


class RoadLines:
    """시와 도로 이름으로 찾는 도로선. 시가 여러 구로 나뉘어도 도로는 시 전체에서 찾는다."""

    def __init__(self, roads: pd.DataFrame, cities: pd.Series) -> None:
        # 도로가 10만 개라 묶음마다 표를 만들지 않고 행 번호로 배열을 자른다
        self._segments = roads[["x", "y", "length"]].to_numpy()
        self._rows = roads.groupby([roads["district"].map(cities), "name"]).indices

    def find(self, city: str, road: str) -> RoadLine | None:
        """도로선. 자료에 없으면 None."""
        rows = self._rows.get((city, road))
        return None if rows is None else RoadLine(*self._segments[rows].T)

    def find_parent(self, city: str, road: str) -> RoadLine | None:
        """번길이 갈라져 나온 도로의 선. 번길이 아니거나 자료에 없으면 None."""
        side_street = SIDE_STREET.fullmatch(road)
        return self.find(city, side_street["parent"]) if side_street else None


def find_misplaced_addresses(
    addresses: pd.DataFrame, roads: pd.DataFrame, cities: pd.Series
) -> np.ndarray:
    """주소마다 위치가 틀렸는지. cities 는 시군구 코드로 찾는 시의 이름이다."""
    lines = RoadLines(roads, cities)
    positions = addresses[["x", "y"]].to_numpy()
    numbers = addresses["number"].to_numpy()
    place_names = addresses["place_name"].to_numpy(dtype=object)
    is_misplaced = np.zeros(len(addresses), bool)
    groups = addresses.groupby([addresses["district"].map(cities), "name"]).indices
    for (city, road), rows in groups.items():
        neighborhood = RoadAddresses(positions[rows], numbers[rows], place_names[rows])
        is_misplaced[rows] = neighborhood.are_misplaced(
            lines.find(city, road), lines.find_parent(city, road)
        )
    return is_misplaced


class RoadAddresses:
    """한 도로에 있는 주소들."""

    def __init__(
        self, positions: np.ndarray, numbers: np.ndarray, place_names: np.ndarray
    ) -> None:
        self._x, self._y = positions.T
        self._place_names = place_names
        # 주소끼리의 거리와 번호 차이
        origins = self._x[:, None], self._y[:, None]
        self._gaps = distance_km(self._x, self._y, origins)
        self._number_gaps = np.abs(numbers[:, None] - numbers)

    def are_misplaced(
        self, line: RoadLine | None, parent_line: RoadLine | None
    ) -> np.ndarray:
        """주소마다 위치가 틀렸는지.

        line 은 이 도로의 선, parent_line 은 번길이 갈라져 나온 도로의 선이다.
        """
        agreement, neighbor_counts = self._compare_neighbors()
        is_alone = neighbor_counts == 0
        disagrees = ~is_alone & (agreement < MIN_AGREEMENT)
        if line:
            road_gaps = line.distances(self._x, self._y)
            is_wrong = (road_gaps > MAX_ROAD_GAP_KM) & disagrees
            is_wrong |= (road_gaps > MAX_LONELY_ROAD_GAP_KM) & is_alone
            return is_wrong & ~self._have_twins(road_gaps > OFF_ROAD_KM)
        is_wrong = disagrees & (neighbor_counts > 1)
        if parent_line:
            parent_gaps = parent_line.distances(self._x, self._y)
            is_detached = parent_gaps > MAX_PARENT_ROAD_GAP_KM
            is_wrong |= is_detached & (is_alone | disagrees)
        return is_wrong & ~self._have_twins(np.ones(len(self._x), bool))

    def _compare_neighbors(self) -> tuple[np.ndarray, np.ndarray]:
        """번호가 가까운 이웃 가운데 거리가 번호 차이와 맞는 비율과, 견준 이웃의 수."""
        number_gaps = np.where(self._number_gaps > 0, self._number_gaps, np.inf)
        nearest = np.argsort(number_gaps, axis=1, kind="stable")[:, :NEIGHBOR_COUNT]
        number_gaps = np.take_along_axis(number_gaps, nearest, axis=1)
        gaps = np.take_along_axis(self._gaps, nearest, axis=1)
        is_neighbor = np.isfinite(number_gaps)
        is_plausible = gaps <= number_gaps * KM_PER_NUMBER + NEIGHBOR_SLACK_KM
        counts = is_neighbor.sum(axis=1)
        agreeing_counts = (is_neighbor & is_plausible).sum(axis=1)
        return agreeing_counts / np.maximum(counts, 1), counts

    def _have_twins(self, is_off_road: np.ndarray) -> np.ndarray:
        """같은 번호를 쓰는 다른 상호가 가까이 있어 단지로 볼 수 있는지."""
        is_twin = self._number_gaps == 0
        is_twin &= self._place_names[:, None] != self._place_names
        # 짝이 도로 옆에 있으면 그쪽이 맞는 위치다. 짝도 떨어져 있어야 넓은 단지로 본다
        gap_limits = np.where(is_off_road, OFF_ROAD_TWIN_GAP_KM, TWIN_GAP_KM)
        return (is_twin & (self._gaps <= gap_limits)).any(axis=1)


def find_misplaced_lots(
    lots: pd.DataFrame, divisions: pd.DataFrame, towns: pd.DataFrame
) -> np.ndarray:
    """지번마다 위치가 틀렸는지. 같은 동·리의 다른 지번과 멀고 그 읍면동에 혼자 있는 것이다."""
    groups = lots.groupby(["district", "name"])
    middles = groups[["x", "y"]].transform("median")
    gaps = distance_km(lots["x"], lots["y"], (middles["x"], middles["y"]))
    usual_gaps = gaps.groupby([lots["district"], lots["name"]]).transform(
        lambda values: np.percentile(values, USUAL_GAP_PERCENTILE)
    )
    counts_in_town = lots.groupby(["district", "name", "town"])["x"].transform("size")
    is_far = gaps > np.maximum(MAX_LOT_GAP_KM, MAX_LOT_GAP_KM * usual_gaps)
    is_comparable = groups["x"].transform("size") >= MIN_LOT_COUNT
    is_misplaced = is_far & is_comparable & (counts_in_town == 1)
    suspects = lots[is_misplaced]
    at_home = suspects.index[are_at_home(suspects, divisions, towns)]
    is_misplaced.loc[at_home] = False
    return is_misplaced.to_numpy()


def are_at_home(
    lots: pd.DataFrame, divisions: pd.DataFrame, towns: pd.DataFrame
) -> np.ndarray:
    """지번마다 동·리의 이름이 그 위치의 읍면동이나 가까운 지명과 같은지."""
    town_names = lots["town"].map(towns.set_index("code")["name"])
    is_in_town = [
        name == town or name in shorten_town_name(town)
        for name, town in zip(lots["name"], town_names, strict=True)
    ]
    homes = lots.reset_index().merge(
        divisions, on=["district", "name"], suffixes=("", "_home")
    )
    home_gaps = distance_km(homes["x_home"], homes["y_home"], (homes["x"], homes["y"]))
    is_home = (homes["town"] == homes["town_home"]) | (home_gaps <= MAX_LOT_GAP_KM)
    return np.array(is_in_town, bool) | lots.index.isin(homes["index"][is_home])
