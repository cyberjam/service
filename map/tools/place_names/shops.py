"""상호의 분포로 사람이 모이는 위치와 번화한 정도를 가늠한다."""

import math
from collections import Counter
from collections.abc import Collection, Sequence

import numpy as np
import pandas as pd

from tools.sources import Layer, Sources

from .points import read_points
from .positions import Position, round_position

# 점은 bbox 의 모서리가 곧 좌표다. confidence 는 실제로 있는 상호일 가능성(0~1)이다.
SHOPS = Layer(
    "shops",
    "theme=places/type=place",
    "bbox.xmin AS x, bbox.ymin AS y",
    "confidence > 0.25 AND coalesce(addresses[1].country, 'KR') = 'KR'",
)

# 상호가 이보다 적으면 가운데가 한쪽 마을로 치우친다.
MIN_SHOPS = 8
# 상호 수를 세는 격자 한 칸의 크기. 약 1km
CELL_DEGREES = 0.01


class Shops:
    """전국의 상호."""

    def __init__(self, points: pd.DataFrame) -> None:
        """points 의 열은 위치(x, y)와 시·군·구(district), 읍·면·동(town)이다."""
        self._positions = points[["x", "y"]].to_numpy()
        self._rows_by_district = points.groupby("district").indices
        self._rows_by_town = points.groupby("town").indices
        cells = self._positions // CELL_DEGREES
        self._counts = Counter(map(tuple, cells.tolist()))

    def center_of_districts(self, districts: Collection[str]) -> Position:
        """시·군·구를 합친 구역에서 상호가 모인 위치."""
        rows = [self._rows_by_district[district] for district in districts]
        return self._find_center(np.concatenate(rows))

    def center_of_town(self, town: str) -> Position | None:
        """읍·면·동에서 상호가 모인 위치. 상호가 적으면 None."""
        rows = self._rows_by_town.get(town, [])
        return self._find_center(rows) if len(rows) >= MIN_SHOPS else None

    def busyness_at(self, position: Position) -> int:
        """번화한 정도. 약 3km 사방에 있는 상호 수의 로그값이다."""
        column, row = (degrees // CELL_DEGREES for degrees in position)
        nearby_count = sum(
            self._counts[column + column_offset, row + row_offset]
            for column_offset in (-1, 0, 1)
            for row_offset in (-1, 0, 1)
        )
        return round(math.log2(1 + nearby_count))

    def _find_center(self, rows: Sequence[int]) -> Position:
        # 평균은 외딴곳에 있는 상호 몇 곳에도 끌려가므로 중앙값을 쓴다.
        return round_position(*np.median(self._positions[rows], axis=0))


def read_shops(sources: Sources) -> Shops:
    """전국의 상호를 읽는다."""
    return Shops(read_points(sources, SHOPS))
