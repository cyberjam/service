"""공고의 발견 장소 문구를 좌표와 오차 반경(km)으로 바꾼다.

규칙은 geocoding/, 기준 데이터는 map/ref 에 있다. 위치가 이상한 공고는 이렇게 확인한다.
실행: cd map && python -m pipeline.geocode '경기도 수원시 장안구' '정자동 놀이터 옆 풀숲'
"""

import argparse
import logging
import sys
from collections.abc import Iterable

from .api_rows import NoticeRow
from .geocoding.locate import locate
from .geocoding.location import Location
from .geocoding.reference import Reference

MAP_LINK = "https://www.openstreetmap.org/?mlat={latitude}&mlon={longitude}&zoom=16"

logger = logging.getLogger(__name__)


def geocode(rows: Iterable[NoticeRow]) -> dict[str, Location]:
    """공고 id(desertionNo)별 위치. 관할 시군구를 알 수 없는 공고는 넣지 않는다."""
    reference = Reference()
    locations = {}
    for row in rows:
        notice_id = row["desertionNo"]
        location = locate_row(reference, row)
        if location:
            locations[notice_id] = location
        else:
            message = "%s 공고를 제외합니다. 관할 시군구를 알 수 없습니다: %r"
            logger.warning(message, notice_id, row.get("orgNm"))
    return locations


def locate_row(reference: Reference, row: NoticeRow) -> Location | None:
    """공고 한 건의 위치. 공고 하나의 오류로 전체 갱신이 멈추지 않게 한다."""
    organization = row.get("orgNm", "")
    # 발견 장소를 해석하다가 오류가 나면 비워 두고 시군구 중심이라도 찾는다
    for written in (row.get("happenPlace", ""), ""):
        try:
            return locate(reference, organization, written)
        except Exception:
            message = "%s 공고의 위치를 찾다가 오류가 났습니다"
            logger.exception(message, row["desertionNo"])
    return None


def main() -> None:
    """관할 기관과 발견 장소를 받아 찾은 위치와 근거를 출력한다."""
    parser = argparse.ArgumentParser(description="발견 장소 하나의 위치를 찾는다")
    parser.add_argument("organization", help="관할 기관. 예: 경기도 수원시 장안구")
    parser.add_argument("written", help="발견 장소. 예: 정자동 놀이터 옆 풀숲")
    options = parser.parse_args()
    location = locate(Reference(), options.organization, options.written)
    if location is None:
        sys.exit("관할 시군구를 알 수 없습니다.")
    longitude, latitude = location.position
    print(f"{location.label} ({location.level}), 오차 {location.radius_km}km")
    print(MAP_LINK.format(latitude=latitude, longitude=longitude))


if __name__ == "__main__":
    main()
