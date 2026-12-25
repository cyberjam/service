"""찾은 위치와 그 근거."""

from dataclasses import dataclass, replace
from enum import StrEnum
from typing import Self

from .points import Position

COORDINATE_DIGITS = 5
RADIUS_DIGITS = 2


class Level(StrEnum):
    """위치를 찾은 방법."""

    ADDRESS = "건물번호 근처"
    LOT = "같은 지번"
    FACILITY = "시설·상호"
    ROAD = "도로의 중간"
    VILLAGE = "리·마을·법정동"
    TOWN = "읍면동 중심"
    DISTRICT = "시군구 중심"


@dataclass(frozen=True)
class Location:
    """위치와 오차 반경. label 은 위치를 정한 이름이다."""

    position: Position
    level: Level
    radius_km: float
    label: str

    def rounded(self) -> Self:
        """좌표는 약 1m, 오차 반경은 10m 단위로 맞춘 위치."""
        longitude, latitude = self.position
        return replace(
            self,
            position=(
                round(longitude, COORDINATE_DIGITS),
                round(latitude, COORDINATE_DIGITS),
            ),
            radius_km=round(self.radius_km, RADIUS_DIGITS),
        )
