"""시설·상호를 조회용으로 정리하고, 청사와 터널의 위치를 보탠다."""

import re
from collections import defaultdict

import geopandas as gpd
import numpy as np
import pandas as pd
import shapely

from pipeline.geocoding.names import may_be_facility, shorten_town_name
from pipeline.geocoding.points import Points, Position, distance_km
from pipeline.geocoding.reference import TOWNS_PER_DISTRICT
from pipeline.geocoding.regions import KM_PER_DEGREE, split_ward
from tools.areas import join_areas

# '안양시청소년수련관'은 청사가 아니다
OFFICE = re.compile("[시군구]청(?!소년)")
OFFICE_NAME = ".+[시군구]청"
PUBLIC_OFFICE_CATEGORIES = ("government_office", "community_and_government")
OFFICE_AREA_KM = 0.5
MAX_OFFICE_GAP_KM = 1.0
# 위치를 정하는 데 필요한, 청사 이름이 든 이웃 지점의 수.
# 이름이 정확히 같은 지점이 없으면 근거가 더 많아야 믿는다
MIN_VOTES = 2
MIN_VOTES_WITHOUT_EXACT_NAME = 3

TUNNEL_MARGIN_KM = 1.0

# 한글이 없는 이름은 'GS25'처럼 대문자와 숫자로 된 것만 쓴다
READABLE_NAME = "[가-힣]|^[A-Z0-9&@-]+$"
# 전화번호가 든 이름은 공개 저장소에 넣지 않는다
PHONE_NUMBER = r"\d{3,4}\D?\d{4}"


def collect_facilities(
    points: list[pd.DataFrame], landmarks: pd.DataFrame, districts: gpd.GeoDataFrame
) -> pd.DataFrame:
    """여러 자료의 시설을 합치고, 청사와 터널의 위치를 보탠다.

    landmarks 는 도로 자료에 있는 터널, 고개, 거리다.
    """
    facilities = settle_offices(pd.concat(points, ignore_index=True), districts)
    collected = pd.concat([facilities, spread_landmarks(landmarks, districts)])
    return collected.sort_values(["x", "y"])


def settle_offices(facilities: pd.DataFrame, districts: pd.DataFrame) -> pd.DataFrame:
    """시·군·구청이 여러 곳에 흩어져 있거나 자료에 없으면 위치를 하나로 정한다."""
    offices = facilities[facilities["name"].str.contains(OFFICE.pattern)]
    replaced, settled = [], []
    for name, codes in list_offices(districts):
        in_area = offices[offices["district"].isin(codes)]
        mentions = in_area[in_area["name"].str.contains(f"{name}(?!소년)")]
        exact = mentions[mentions["name"] == name]
        position = find_office(mentions, exact)
        if position is None or is_already_found(exact, position):
            continue
        x, y = position
        settled += [{"district": code, "name": name, "x": x, "y": y} for code in codes]
        replaced += [*exact.index]
    return pd.concat([facilities.drop(index=replaced), pd.DataFrame(settled)])


def list_offices(districts: pd.DataFrame) -> list[tuple[str, list[int]]]:
    """청사의 이름과, 그 청사를 찾을 시군구. 시청은 그 시의 모든 구에서 찾는다."""
    codes_by_city = defaultdict(list)
    ward_offices = []
    for district in districts.itertuples():
        city, ward = split_ward(district.name)
        codes_by_city[district.province, city].append(district.code)
        if ward != city:
            ward_offices.append((f"{ward}청", [district.code]))
    city_offices = [(f"{city}청", codes) for (_, city), codes in codes_by_city.items()]
    return city_offices + ward_offices


def find_office(mentions: pd.DataFrame, exact: pd.DataFrame) -> Position | None:
    """청사의 위치. 청사 이름이 든 지점이 가장 많이 모인 곳이며, 정할 수 없으면 None.

    mentions 는 '수원시청앞'처럼 청사 이름이 든 지점, exact 는 이름이 꼭 같은 지점이다.
    """
    candidates = exact if len(exact) else mentions
    min_votes = MIN_VOTES if len(exact) else MIN_VOTES_WITHOUT_EXACT_NAME
    votes = count_votes(candidates, mentions)
    if votes.max(initial=0) < min_votes:
        return None
    x, y = candidates["x"].to_numpy(), candidates["y"].to_numpy()
    best = int(np.argmax(votes))
    gaps = distance_km(x, y, (x[best], y[best]))
    has_rival = (votes[gaps > MAX_OFFICE_GAP_KM] == votes[best]).any()
    if has_rival:
        return None
    is_public_office = (
        candidates["category"].isin(PUBLIC_OFFICE_CATEGORIES).to_numpy()
        & (gaps <= MAX_OFFICE_GAP_KM)
        & (votes * 2 >= votes[best])
    )
    # 이름이 꼭 같은 관공서가 있으면 정류장이나 상가보다 그쪽을 믿는다
    is_certain = len(exact) and is_public_office.any()
    chosen = is_public_office if is_certain else gaps <= OFFICE_AREA_KM
    return float(np.median(x[chosen])), float(np.median(y[chosen]))


def count_votes(candidates: pd.DataFrame, mentions: pd.DataFrame) -> np.ndarray:
    """후보마다 가까이에 있는, 청사 이름이 든 지점의 수."""
    origins = candidates[["x"]].to_numpy(), candidates[["y"]].to_numpy()
    gaps = distance_km(mentions["x"].to_numpy(), mentions["y"].to_numpy(), origins)
    return (gaps <= OFFICE_AREA_KM).sum(axis=1)


def is_already_found(exact: pd.DataFrame, position: Position) -> bool:
    """이름으로 찾은 위치가 이미 맞는지. 맞으면 원자료를 그대로 둔다."""
    points = Points({"x": exact["x"].to_numpy(), "y": exact["y"].to_numpy()})
    center = points.center(MAX_OFFICE_GAP_KM)
    return center is not None and distance_km(*center, position) <= OFFICE_AREA_KM


def spread_landmarks(
    landmarks: pd.DataFrame, districts: gpd.GeoDataFrame
) -> pd.DataFrame:
    """이름 있는 터널, 고개, 거리. 터널은 1km 안의 이웃 시군구에서도 찾게 한다."""
    is_tunnel = landmarks["name"].str.endswith("터널")
    tunnels = landmarks[is_tunnel].drop(columns="district")
    areas = districts[["code", "geometry"]].rename(columns={"code": "district"})
    margin = TUNNEL_MARGIN_KM / KM_PER_DEGREE
    areas["geometry"] = shapely.buffer(areas.geometry.to_numpy(), margin)
    columns = ["district", "name", "x", "y"]
    spread = join_areas(tunnels, areas)[columns]
    return pd.concat([landmarks[~is_tunnel][columns], spread])


def keep_searchable(
    facilities: pd.DataFrame, villages: pd.DataFrame, towns: pd.DataFrame
) -> pd.DataFrame:
    """발견 장소 문구로 찾을 수 있는 이름만 남긴다. 지명과 같은 이름은 지명으로 찾는다."""
    names = facilities["name"]
    is_written = names.str.contains(READABLE_NAME) & ~names.str.contains(PHONE_NUMBER)
    is_office = names.str.fullmatch(OFFICE_NAME)
    regions = list_region_names(villages, towns)
    is_region = [
        key in regions for key in zip(facilities["district"], names, strict=True)
    ]
    is_facility = names.map(may_be_facility) & ~np.array(is_region, bool)
    return facilities[is_written & (is_office | is_facility)]


def list_region_names(
    villages: pd.DataFrame, towns: pd.DataFrame
) -> set[tuple[int, str]]:
    """시군구마다 읍면동과 동·리의 이름."""
    regions = {*zip(villages["district"], villages["name"], strict=True)}
    for code, town in zip(towns["code"], towns["name"], strict=True):
        for name in (town, *shorten_town_name(town)):
            regions.add((code // TOWNS_PER_DISTRICT, name))
    return regions
