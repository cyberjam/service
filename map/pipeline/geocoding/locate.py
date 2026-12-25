"""발견 장소 문구 하나의 위치를 찾는다."""

from collections.abc import Callable

from .by_address import locate_by_lot, locate_by_road
from .by_facility import locate_by_facility, locate_by_office
from .by_region import (
    locate_by_district,
    locate_by_town,
    locate_by_village,
    locate_by_village_stem,
)
from .location import Location
from .place import Place, read_place
from .reference import Reference

# 앞의 방법일수록 위치가 정확하다. 찾지 못하면 다음 방법으로 내려간다
STEPS: tuple[Callable[[Reference, Place], Location | None], ...] = (
    locate_by_road,
    locate_by_lot,
    locate_by_facility,
    locate_by_office,
    locate_by_village,
    locate_by_town,
    locate_by_village_stem,
    locate_by_district,
)


def locate(reference: Reference, organization: str, written: str) -> Location | None:
    """관할 기관 이름과 발견 장소의 위치. 관할 시군구를 알 수 없으면 None."""
    place = read_place(reference, organization, written)
    if place is None:
        return None
    location = next(filter(None, (step(reference, place) for step in STEPS)))
    return location.rounded()
