"""지오코딩에 쓰는 기준 데이터(map/ref)를 읽고 조회한다."""

import json
from collections import defaultdict
from collections.abc import Iterable, Iterator
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq

from .names import shorten_town_name
from .points import COORDINATE_SCALE, Points, PointTable, Position
from .regions import (
    FORMER_PROVINCES,
    PROVINCE_KIND,
    Border,
    District,
    Town,
    shorten_province,
)

REFERENCE_DIRECTORY = Path(__file__).resolve().parents[2] / "ref"
# 읍면동 코드(8자리)를 이만큼 나누면 시군구 코드(5자리)가 된다
TOWNS_PER_DISTRICT = 1_000
# 동·리가 어느 읍면동에 있는지 모를 때 쓰는 코드
UNKNOWN_TOWN = -1


class Reference:
    """시군구, 읍면동과 이름으로 찾는 지점의 표."""

    def __init__(self, directory: Path = REFERENCE_DIRECTORY) -> None:
        source = json.loads((directory / "districts.json").read_text("utf-8"))
        self.districts = {
            code: District(code, name, province, area, (x, y))
            for code, name, province, area, x, y in source["districts"]
        }
        # 여러 구를 합친 영역의 중심. 열쇠는 '41111 41113'처럼 이어 쓴 시군구 코드다
        self._joint_centers = source["jointCenters"]
        self._districts_by_province = group_by_province(self.districts.values())
        self._current_provinces = index_province_names(self._districts_by_province)

        self.towns = {town.code: town for town in read_towns(directory)}
        self._towns_by_name = index_town_names(self.towns.values())

        self.roads = PointTable(directory / "roads.parquet")
        self.addresses = PointTable(directory / "addresses.parquet")
        self.lots = PointTable(directory / "lots.parquet")
        self.villages = PointTable(directory / "villages.parquet")
        self.facilities = PointTable(directory / "facilities.parquet")

    def districts_in(self, province: str) -> list[District]:
        """시·도의 시군구. 줄인 이름과 예전 이름, 통합돼 처음 보는 이름도 찾는다."""
        if province in self._current_provinces:
            return self._districts_by_province[self._current_provinces[province]]
        if not PROVINCE_KIND.search(province):
            return []
        # '대구경북통합특별시'에는 대구와 경북이 들어 있다
        merged_provinces = {
            current_name
            for name, current_name in self._current_provinces.items()
            if name in province
        }
        return [
            district
            for current_name in sorted(merged_provinces)
            for district in self._districts_by_province[current_name]
        ]

    def province_names(self, province: str) -> frozenset[str]:
        """시·도를 부르는 모든 이름. 줄인 이름과 예전 이름도 있다."""
        return frozenset(
            name
            for name, current_name in self._current_provinces.items()
            if current_name == province
        )

    def towns_in(self, district: int) -> dict[str, list[int]]:
        """시군구의 읍면동 이름과 코드. 번호를 뺀 이름도 있다."""
        return self._towns_by_name.get(district, {})

    def is_region(self, districts: Iterable[int], name: str) -> bool:
        """읍면동이나 동·리의 이름인지."""
        is_town = any(name in self.towns_in(district) for district in districts)
        return is_town or self.villages.has(districts, name)

    def is_near(self, position: Position, towns: list[int], margin_km: float) -> bool:
        """읍면동 중 한 곳의 경계에서 margin_km 안인지. 읍면동을 모르면 참이다."""
        borders = (self.towns[town].border for town in towns)
        return not towns or any(
            border.is_near(position, margin_km) for border in borders
        )

    def are_near(
        self, points: Points, towns: list[int], margin_km: float
    ) -> np.ndarray:
        """지점마다 is_near 를 구한 배열."""
        positions = (points.position(index) for index in range(len(points)))
        return np.array(
            [self.is_near(position, towns, margin_km) for position in positions], bool
        )

    def center_of(self, districts: list[int]) -> Position:
        """시군구를 합친 영역의 중심. 미리 구해 두지 않은 조합이면 첫 시군구의 중심."""
        joint_center = self._joint_centers.get(" ".join(map(str, sorted(districts))))
        return tuple(joint_center or self.districts[districts[0]].position)


def group_by_province(districts: Iterable[District]) -> dict[str, list[District]]:
    """시·도 → 시군구"""
    groups = defaultdict(list)
    for district in districts:
        groups[district.province].append(district)
    return dict(groups)


def index_province_names(provinces: Iterable[str]) -> dict[str, str]:
    """줄인 이름과 예전 이름 → 현재 시·도 이름"""
    current_names = FORMER_PROVINCES | {province: province for province in provinces}
    return {
        name: current_name
        for province, current_name in current_names.items()
        for name in (province, *shorten_province(province))
    }


def read_towns(directory: Path) -> Iterator[Town]:
    """읍면동 표를 읽는다. 경계선은 중심에서 떨어진 거리로 저장돼 있다."""
    for row in pq.read_table(directory / "towns.parquet").to_pylist():
        center = np.array([row["x"], row["y"]])
        offsets = np.column_stack([row["border_x"], row["border_y"]])
        border = Border((center + offsets) / COORDINATE_SCALE, row["ring_sizes"])
        x, y = (center / COORDINATE_SCALE).tolist()
        yield Town(row["code"], row["name"], row["area"], (x, y), border)


def index_town_names(towns: Iterable[Town]) -> dict[int, dict[str, list[int]]]:
    """시군구 → 이름 → 읍면동 코드. '정자1동'은 '정자동'으로도 찾는다."""
    index = defaultdict(lambda: defaultdict(list))
    for town in towns:
        names = index[town.code // TOWNS_PER_DISTRICT]
        for name in (town.name, *shorten_town_name(town.name)):
            names[name].append(town.code)
    return index
