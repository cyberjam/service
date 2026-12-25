"""상호의 주소에서 건물번호와 지번의 위치를 뽑는다."""

import re

import pandas as pd

from pipeline.geocoding.names import normalize
from pipeline.geocoding.reference import UNKNOWN_TOWN

ROAD_ADDRESS = re.compile(
    r"""
    (?:^|\s)(?P<road>[가-힣0-9·]+[로길])\s*   # 은하로
    (?P<side_street>\d+번?[가-하]?길)?\s*     # 12번길, 12가길
    (?P<number>\d{1,5})(?!\d)(?:-\d+)?       # 건물번호 5. 부번은 버린다
    (?!\s*번?[가-하]?길)                      # '은하로 12 번길'의 12는 건물번호가 아니다
    """,
    re.VERBOSE,
)
LOT_ADDRESS = re.compile(
    r"""
    (?:^|\s)(?P<name>[가-힣]+\d*[동리가])\s*       # 새벽동, 솔잎리
    (?:산\s*)?(?P<number>\d{1,5})(?:-\d+)?        # 지번 12. '산'과 부번은 버린다
    (?:번지)?(?=\s|,|$)                            # '101동'의 101은 지번이 아니다
    """,
    re.VERBOSE,
)
# 동·리의 지번이 이만큼 모이면 가운데를 그 동·리의 위치로 쓴다
MIN_VILLAGE_LOT_COUNT = 4
# 앞의 도로 이름을 잃은 '3번길'은 다른 도로의 번길과 구별되지 않는다
NAMELESS_STREET = re.compile(r"\d*번?[가-하]?길")
# 서로 다른 주소가 이만큼 몰린 좌표는 위치를 모르는 상호를 모아 둔 대표점이다
MIN_PILE_SIZE = 6
SPOT_DIGITS = 5


def parse_road_addresses(places: pd.DataFrame) -> pd.DataFrame:
    """도로 이름(name)과 건물번호(number). place 는 원래 상호의 순번이다."""
    found = {}
    for place, address in places["address"].dropna().items():
        if match := ROAD_ADDRESS.search(address):
            name = normalize(match["road"] + (match["side_street"] or ""))
            if not NAMELESS_STREET.fullmatch(name):
                found[place] = (name, int(match["number"]))
    return attach_places(found, places)


def parse_lots(places: pd.DataFrame) -> pd.DataFrame:
    """동·리 이름(name)과 지번(number)."""
    matches = {
        place: LOT_ADDRESS.search(address)
        for place, address in places["address"].dropna().items()
    }
    found = {
        place: (match["name"], int(match["number"]))
        for place, match in matches.items()
        if match
    }
    return attach_places(found, places)


def attach_places(
    found: dict[int, tuple[str, int]], places: pd.DataFrame
) -> pd.DataFrame:
    """주소에서 뽑은 이름과 번호에 상호의 이름과 위치를 붙인다."""
    addresses = pd.DataFrame.from_dict(
        found, orient="index", columns=["name", "number"]
    )
    located = places[["name", "x", "y", "town", "district"]]
    located = located.rename(columns={"name": "place_name"})
    return addresses.join(located).rename_axis("place").reset_index()


def drop_piles(tables: list[pd.DataFrame]) -> list[pd.DataFrame]:
    """서로 다른 주소가 몰린 대표점을 뺀다. 모든 표의 주소를 함께 센다."""
    addresses = pd.concat(tables, keys=range(len(tables)))
    address_ids = addresses.groupby(["district", "name", "number"]).ngroup()
    spots = [addresses["x"].round(SPOT_DIGITS), addresses["y"].round(SPOT_DIGITS)]
    is_pile = address_ids.groupby(spots).transform("nunique") >= MIN_PILE_SIZE
    table_numbers = addresses.index.get_level_values(0)
    return [
        addresses[~is_pile & (table_numbers == number)].reset_index(drop=True)
        for number in range(len(tables))
    ]


def find_new_villages(lots: pd.DataFrame, divisions: pd.DataFrame) -> pd.DataFrame:
    """지명 자료에 없는 동·리. 지번들의 가운데를 위치로 쓴다."""
    groups = lots.groupby(["district", "name"])
    villages = groups[["x", "y"]].median()
    known = pd.MultiIndex.from_frame(divisions[["district", "name"]])
    is_new = (groups.size() >= MIN_VILLAGE_LOT_COUNT) & ~villages.index.isin(known)
    return villages[is_new].reset_index().assign(town=UNKNOWN_TOWN)
