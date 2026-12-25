"""웹 지도 타일의 번호와 좌표를 계산한다.

세계 좌표는 웹 메르카토르 도법으로 펼친 전 세계를 0~1 로 나타낸 값이다.
"""

from typing import NamedTuple, Self

import numpy as np

from .encoding import TILE_GRID

# 서·남·동·북쪽 끝의 경도와 위도
type Bounds = tuple[float, float, float, float]


class Tile(NamedTuple):
    """웹 지도 타일. 줌이 1 커질 때마다 타일 하나가 네 개로 나뉜다."""

    zoom: int
    x: int
    y: int

    @classmethod
    def containing(cls, longitude: float, latitude: float, zoom: int) -> Self:
        """위치를 포함하는 타일."""
        [[x, y]] = to_world(np.array([[longitude, latitude]])) * 2**zoom
        return cls(zoom, int(x), int(y))

    @property
    def name(self) -> str:
        """자료에서 타일을 찾는 이름. '218_99'"""
        return f"{self.x}_{self.y}"

    @property
    def world_bounds(self) -> tuple[float, float, float, float]:
        """세계 좌표에서 차지하는 범위. 왼쪽, 위, 오른쪽, 아래 순서다."""
        count = 2**self.zoom
        left, top = self.x / count, self.y / count
        return left, top, left + 1 / count, top + 1 / count

    def ancestor(self, zoom: int) -> Self:
        """이 타일을 포함하는 더 넓은 타일."""
        scale = 2 ** (self.zoom - zoom)
        return self._make((zoom, self.x // scale, self.y // scale))

    def to_grid(self, positions: np.ndarray) -> np.ndarray:
        """세계 좌표를 이 타일의 격자 좌표로 바꾼다."""
        return (positions * 2**self.zoom - (self.x, self.y)) * TILE_GRID


def to_world(positions: np.ndarray) -> np.ndarray:
    """[경도, 위도] 행을 세계 좌표 [x, y] 행으로 바꾼다."""
    longitudes, latitudes = positions.T
    x = (longitudes + 180) / 360
    y = (1 - np.arcsinh(np.tan(np.radians(latitudes))) / np.pi) / 2
    return np.column_stack([x, y])


def cover(bounds: Bounds, zoom: int) -> list[Tile]:
    """범위를 빈틈없이 덮는 타일."""
    west, south, east, north = bounds
    first = Tile.containing(west, north, zoom)
    last = Tile.containing(east, south, zoom)
    return [
        Tile(zoom, x, y)
        for x in range(first.x, last.x + 1)
        for y in range(first.y, last.y + 1)
    ]
