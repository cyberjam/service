"""역, 법정동, 마을의 지점을 고르고 이름을 정리한다."""

import re

import pandas as pd

from tools.sources import CENTER, DIVISIONS, HAS_HANGUL, NAME, Layer, Sources

from .regions import assign_regions

STATIONS = Layer(
    "stations",
    "theme=base/type=infrastructure",
    f"{NAME}, {CENTER}",
    f"class IN ('railway_station', 'subway_station', 'railway_halt') AND {HAS_HANGUL}",
)

# 폐역, 선로 시설, 출구
NOT_A_STATION = "폐|옛|구내|승강장|출구"
NOTE_OR_SPACE = re.compile(r"\(.*?\)|\s")


def read_stations(sources: Sources) -> pd.DataFrame:
    """전국의 역."""
    return merge_stations(read_points(sources, STATIONS))


def read_divisions(sources: Sources) -> pd.DataFrame:
    """전국의 읍·면, 법정동, 마을.

    category 는 town(읍·면), microhood(법정동), village 와 hamlet(리와 자연마을),
    neighborhood('10통', '도곡5리' 같은 작은 구획) 중 하나다.
    """
    return read_points(sources, DIVISIONS)


def read_points(sources: Sources, layer: Layer) -> pd.DataFrame:
    """지점의 위치(x, y)와 그곳의 시·군·구(district), 읍·면·동(town)."""
    return assign_regions(sources.read_layer(layer), sources.read_boundaries("emd"))


def merge_stations(points: pd.DataFrame) -> pd.DataFrame:
    """노선마다 따로 찍힌 지점을 역 하나로 합친다."""
    is_station = ~points["name"].str.contains(NOT_A_STATION)
    groups = points[is_station].groupby(["district", "name"], as_index=False)
    stations = groups[["x", "y"]].mean()
    stations["name"] = stations["name"].map(to_station_name)
    # '부산'(철도)과 '부산역'(지하철)은 이제 이름이 같다. 이름순으로 앞선 철도역을 쓴다.
    return stations.drop_duplicates(["district", "name"])


def to_station_name(name: str) -> str:
    """'신창(순천향대)' → '신창역'"""
    station = NOTE_OR_SPACE.sub("", name)
    return station if station.endswith("역") else f"{station}역"
