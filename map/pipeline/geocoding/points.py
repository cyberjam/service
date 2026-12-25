"""이름이 같은 지점의 묶음과, 시군구와 이름으로 지점을 찾는 표."""

from bisect import bisect_left
from collections.abc import Iterable, Iterator
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq

# 경도와 위도
type Position = tuple[float, float]

# 기준 데이터는 경도와 위도를 이만큼 곱한 정수로 저장한다. 소수 5자리는 약 1m다
COORDINATE_SCALE = 100_000
KM_PER_LONGITUDE_AT_EQUATOR = 111.32
KM_PER_LATITUDE = 110.95
# 이름이 같은 다른 곳이 20%까지 섞여 있어도 나머지가 모여 있으면 믿는다
GATHERED_PERCENTILE = 80


def distance_km(x: np.ndarray, y: np.ndarray, position: Position) -> np.ndarray:
    """한 위치에서 여러 지점까지의 거리."""
    middle_latitude = np.radians((y + position[1]) / 2)
    km_per_longitude = KM_PER_LONGITUDE_AT_EQUATOR * np.cos(middle_latitude)
    return np.hypot(
        (x - position[0]) * km_per_longitude, (y - position[1]) * KM_PER_LATITUDE
    )


class Points:
    """이름이 같은 지점들. 건물번호, 읍면동처럼 지점마다 붙는 값도 함께 둔다."""

    def __init__(self, columns: dict[str, np.ndarray]) -> None:
        self._columns = columns
        self.x = columns["x"]
        self.y = columns["y"]

    def __len__(self) -> int:
        return len(self.x)

    def __getitem__(self, column: str) -> np.ndarray:
        return self._columns[column]

    @classmethod
    def join(cls, groups: list["Points"]) -> "Points":
        """여러 시군구에서 찾은 지점을 합친다."""
        return cls(
            {
                column: np.concatenate([group[column] for group in groups])
                for column in groups[0]._columns
            }
        )

    def select(self, is_chosen: np.ndarray) -> "Points":
        """조건이 참인 지점만 남긴다."""
        return Points(
            {column: values[is_chosen] for column, values in self._columns.items()}
        )

    def position(self, index: int) -> Position:
        """index 번째 지점의 위치."""
        return float(self.x[index]), float(self.y[index])

    def center(self, limit_km: float) -> Position | None:
        """지점이 limit_km 안에 모여 있을 때 그 가운데. 흩어져 있으면 None."""
        if not len(self):
            return None
        middle = float(np.median(self.x)), float(np.median(self.y))
        distances = distance_km(self.x, self.y, middle)
        is_gathered = np.percentile(distances, GATHERED_PERCENTILE) <= limit_km
        return middle if is_gathered else None


class PointTable:
    """(시군구 코드, 이름)으로 지점을 찾는 표. 파일은 이 순서로 정렬돼 있다."""

    def __init__(self, path: Path) -> None:
        table = pq.read_table(path).combine_chunks()
        districts = table["district"].to_pylist()
        self._names = table["name"].to_pylist()
        # 튜플 대신 문자열을 열쇠로 쓰면 메모리를 적게 쓴다. 시군구 코드는 모두 5자리다
        self._keys = [
            f"{district}{name}"
            for district, name in zip(districts, self._names, strict=True)
        ]
        self._rows = {key: row for row, key in enumerate(self._keys)}
        lists = {name: table[name].chunk(0) for name in table.column_names[2:]}
        self._offsets = lists["x"].offsets.to_numpy()
        self._columns = {
            name: values.values.to_numpy() for name, values in lists.items()
        }
        for axis in ("x", "y"):
            self._columns[axis] = self._columns[axis] / COORDINATE_SCALE

    def has(self, districts: Iterable[int], name: str) -> bool:
        """시군구 중 한 곳에라도 이름이 같은 지점이 있는지."""
        return any(f"{district}{name}" in self._rows for district in districts)

    def find(self, districts: Iterable[int], name: str) -> Points | None:
        """이름이 같은 지점."""
        rows = (self._rows.get(f"{district}{name}") for district in districts)
        return self._read([row for row in rows if row is not None])

    def find_prefix(self, districts: Iterable[int], prefix: str) -> Points | None:
        """이름이 prefix 로 시작하는 지점."""
        rows = [
            row for district in districts for row in self._rows_from(district, prefix)
        ]
        return self._read(rows)

    def names_in(self, district: int) -> list[str]:
        """시군구 안의 모든 이름."""
        return [self._names[row] for row in self._rows_from(district, "")]

    def _rows_from(self, district: int, prefix: str) -> Iterator[int]:
        start = f"{district}{prefix}"
        row = bisect_left(self._keys, start)
        while row < len(self._keys) and self._keys[row].startswith(start):
            yield row
            row += 1

    def _read(self, rows: list[int]) -> Points | None:
        return Points.join([self._read_row(row) for row in rows]) if rows else None

    def _read_row(self, row: int) -> Points:
        span = slice(self._offsets[row], self._offsets[row + 1])
        return Points({name: values[span] for name, values in self._columns.items()})
