"""시·도, 시군구, 읍면동."""

import re
from dataclasses import dataclass

import numpy as np

from .points import Position

PROVINCE_KIND = re.compile("(특별자치[도시]|통합특별시|특별시|광역시|도)$")
# 이름이 바뀌기 전의 시·도. 발견 장소에는 예전 이름을 적는 보호소가 있다
FORMER_PROVINCES = {
    "강원도": "강원특별자치도",
    "전라북도": "전북특별자치도",
    "전라남도": "전남광주통합특별시",
    "광주광역시": "전남광주통합특별시",
    "제주도": "제주특별자치도",
}
CITY_WITH_WARD = re.compile("(?P<city>.+?시)(?P<ward>.+구)")
# 경도와 위도 1도를 모두 100km로 어림해 경계선까지의 거리를 잰다
KM_PER_DEGREE = 100


def shorten_province(province: str) -> set[str]:
    """충청남도 → 충청남, 충남"""
    stem = PROVINCE_KIND.sub("", province)
    return {stem, re.sub("^(.)[가-힣]([남북])$", r"\1\2", stem)}


def split_ward(district_name: str) -> tuple[str, str]:
    """수원시장안구 → 수원시, 장안구. 일반구가 아니면 둘 다 원래 이름이다."""
    match = CITY_WITH_WARD.fullmatch(district_name)
    return (match["city"], match["ward"]) if match else (district_name, district_name)


@dataclass(frozen=True)
class District:
    """시군구. 일반구가 있는 시는 구마다 하나씩 있다(수원시장안구)."""

    code: int
    name: str
    province: str
    area: float
    position: Position

    @property
    def city(self) -> str:
        """일반구를 뗀 이름. 수원시장안구 → 수원시"""
        return split_ward(self.name)[0]

    @property
    def ward(self) -> str:
        """시를 뗀 이름. 수원시장안구 → 장안구"""
        return split_ward(self.name)[1]


class Border:
    """읍면동의 경계선. 섬처럼 떨어진 땅이 있으면 고리가 여러 개다."""

    def __init__(self, points: np.ndarray, ring_sizes: list[int]) -> None:
        """points 는 모든 고리의 점을 이은 배열, ring_sizes 는 고리마다 점의 수."""
        ring_ends = np.cumsum(ring_sizes)
        next_indexes = np.arange(1, len(points) + 1)
        next_indexes[ring_ends - 1] = ring_ends - ring_sizes
        self._starts = points
        self._ends = points[next_indexes]
        self._low, self._high = points.min(axis=0), points.max(axis=0)

    def is_near(self, position: Position, margin_km: float) -> bool:
        """안쪽이거나 경계선에서 margin_km 안인지."""
        margin = margin_km / KM_PER_DEGREE
        if np.any(position < self._low - margin):
            return False
        if np.any(position > self._high + margin):
            return False
        return self._contains(position) or self._distance(position) < margin

    def _contains(self, position: Position) -> bool:
        # 동쪽으로 뻗은 반직선이 경계선과 홀수 번 만나면 안쪽이다
        x, y = position
        is_crossing = (self._starts[:, 1] > y) != (self._ends[:, 1] > y)
        x1, y1 = self._starts[is_crossing].T
        x2, y2 = self._ends[is_crossing].T
        crossing_x = x1 + (y - y1) / (y2 - y1) * (x2 - x1)
        return bool(np.count_nonzero(crossing_x > x) % 2)

    def _distance(self, position: Position) -> float:
        """경계선까지의 거리(도)."""
        edges = self._ends - self._starts
        offsets = np.asarray(position) - self._starts
        squared_lengths = np.maximum((edges**2).sum(axis=1), np.finfo(float).tiny)
        # 선분에서 가장 가까운 점의 위치. 0은 시작점, 1은 끝점
        ratios = np.clip((offsets * edges).sum(axis=1) / squared_lengths, 0, 1)
        gaps = offsets - ratios[:, None] * edges
        return float(np.hypot(gaps[:, 0], gaps[:, 1]).min())


@dataclass(frozen=True)
class Town:
    """읍면동."""

    code: int
    name: str
    area: float
    position: Position
    border: Border
