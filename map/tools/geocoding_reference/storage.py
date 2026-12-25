"""기준 데이터를 조회에 맞는 형식으로 저장한다."""

import itertools
import json
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq
import shapely

from pipeline.geocoding.jurisdiction import FEW_DISTRICTS
from pipeline.geocoding.names import MAX_NAME_LENGTH
from pipeline.geocoding.points import COORDINATE_SCALE
from pipeline.geocoding.regions import split_ward

MIN_NAME_LENGTH = 2
COORDINATE_DIGITS = 5
MAX_NUMBER = np.iinfo(np.int32).max
INTEGER_LIST = pa.list_(pa.int32())
# 파일을 한 덩어리로 써야 압축이 잘 된다. 읽을 때도 항상 전체를 읽는다
PAGE_SIZE = 1 << 26


def save_points(points: pd.DataFrame, path: Path, extra_columns: list[str]) -> None:
    """(시군구, 이름)마다 한 줄로 묶어 저장한다. 같은 이름 안에서는 받은 순서를 지킨다."""
    is_usable = points["name"].str.len().between(MIN_NAME_LENGTH, MAX_NAME_LENGTH)
    points = points[is_usable].sort_values(["district", "name"], kind="stable")
    is_first = ~points.duplicated(["district", "name"]).to_numpy()
    offsets = pa.array(np.append(np.flatnonzero(is_first), len(points)), pa.int32())
    values = {"x": to_integers(points["x"]), "y": to_integers(points["y"])}
    for column in extra_columns:
        values[column] = points[column].to_numpy(np.int32)
    keys = points[is_first]
    columns = {
        "district": pa.array(keys["district"].to_numpy(np.int32)),
        "name": pa.array(keys["name"].tolist()),
        **{
            column: pa.ListArray.from_arrays(offsets, pa.array(numbers))
            for column, numbers in values.items()
        },
    }
    write_parquet(pa.table(columns), path)


def save_towns(towns: gpd.GeoDataFrame, path: Path) -> None:
    """읍면동의 이름, 넓이, 중심과 경계선. 경계선은 중심에서 떨어진 거리로 줄여 쓴다."""
    centers = find_centers(towns.geometry)
    rings = [
        [to_integers(shapely.get_coordinates(part.exterior)[:-1]) for part in parts]
        for parts in map(shapely.get_parts, towns.geometry)
    ]
    offsets = [
        np.concatenate(town_rings) - center
        for town_rings, center in zip(rings, centers, strict=True)
    ]
    ring_sizes = [[len(ring) for ring in town_rings] for town_rings in rings]
    columns = {
        "code": pa.array(towns["code"], pa.int32()),
        "name": pa.array(towns["name"].tolist()),
        "area": pa.array(towns["area"].round(), pa.int32()),
        "x": pa.array(centers[:, 0]),
        "y": pa.array(centers[:, 1]),
        "ring_sizes": pa.array(ring_sizes, INTEGER_LIST),
        "border_x": pa.array([offset[:, 0] for offset in offsets], INTEGER_LIST),
        "border_y": pa.array([offset[:, 1] for offset in offsets], INTEGER_LIST),
    }
    write_parquet(pa.table(columns), path)


def find_centers(shapes: gpd.GeoSeries) -> np.ndarray:
    """도형의 무게중심. 도형 밖이면 안쪽의 점을 쓴다."""
    centroids = shapely.centroid(shapes.to_numpy())
    is_inside = shapely.contains(shapes.to_numpy(), centroids)
    inner_points = shapely.point_on_surface(shapes.to_numpy())
    centers = np.where(is_inside, centroids, inner_points)
    return to_integers(shapely.get_coordinates(centers))


def save_districts(districts: gpd.GeoDataFrame, path: Path) -> None:
    """시군구의 이름, 넓이, 중심과, 여러 시군구를 합친 영역의 중심."""
    rows = [
        (
            row.code,
            row.name,
            row.province,
            round(row.area),
            *inner_point([row.geometry]),
        )
        for row in districts.itertuples()
    ]
    shapes = districts.set_index("code").geometry
    joint_centers = {
        " ".join(map(str, codes)): inner_point(shapes.loc[[*codes]])
        for codes in list_joint_districts(districts)
    }
    text = json.dumps(
        {"districts": rows, "jointCenters": joint_centers}, ensure_ascii=False
    )
    # 줄마다 시군구가 하나씩 있어야 바뀐 곳을 비교하기 쉽다
    path.write_text(text.replace("], ", "],\n") + "\n", "utf-8")


def list_joint_districts(districts: pd.DataFrame) -> list[tuple[int, ...]]:
    """한 공고의 관할이 될 수 있는 조합: 같은 시의 구, 시군구가 적은 시·도의 시군구"""
    cities = districts["name"].map(lambda name: split_ward(name)[0])
    codes = districts["code"]
    by_city = codes.groupby([districts["province"], cities]).agg(sorted)
    by_province = codes.groupby(districts["province"]).agg(sorted)
    small_provinces = by_province[by_province.map(len) <= FEW_DISTRICTS]
    return sorted(
        combination
        for group in [*by_city, *small_provinces]
        for size in range(2, len(group) + 1)
        for combination in itertools.combinations(group, size)
    )


def inner_point(shapes: list) -> tuple[float, float]:
    """합친 도형의 안쪽에 있는 점."""
    point = shapely.point_on_surface(shapely.union_all([*shapes]))
    return round(point.x, COORDINATE_DIGITS), round(point.y, COORDINATE_DIGITS)


def to_integers(degrees: np.ndarray) -> np.ndarray:
    """경도와 위도를 저장할 정수로 바꾼다."""
    return np.round(np.asarray(degrees) * COORDINATE_SCALE).astype(np.int32)


def write_parquet(table: pa.Table, path: Path) -> None:
    """정렬된 이름은 앞 이름과 겹치는 부분을 빼고, 정수는 바이트 자리별로 모아 압축한다."""
    encodings = {"name": "DELTA_BYTE_ARRAY"}
    for field in table.schema:
        if pa.types.is_list(field.type):
            encodings[f"{field.name}.list.element"] = "BYTE_STREAM_SPLIT"
        elif field.name not in ("name", "district"):
            encodings[field.name] = "BYTE_STREAM_SPLIT"
    pq.write_table(
        table,
        path,
        compression="zstd",
        compression_level=22,
        use_dictionary=["district"],
        column_encoding=encodings,
        write_statistics=False,
        row_group_size=len(table),
        data_page_size=PAGE_SIZE,
    )
