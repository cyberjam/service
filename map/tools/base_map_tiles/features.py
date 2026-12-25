"""받은 타일에서 지도에 그릴 도형을 골라 단순하게 만든다.

무엇을 그릴지는 LAYERS, 줌마다 얼마나 자세히 그릴지는 *_PRECISIONS 에서 정한다.
레이어를 새로 만들 때는 encoding.py 의 Layer 에 번호를 추가하고, 화면에 그리는 모양을
site/static/js/map/ 의 lineStyles.js(선)나 tilePainter.js(면)에서 정한다.
"""

from collections import defaultdict
from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass
from itertools import groupby

import mapbox_vector_tile
import numpy as np
import shapely
from shapely.geometry import shape as to_geometry

from .encoding import AREA_LAYERS, TILE_GRID, Layer, Ring, Shape

# 레이어마다 묶은 도형. 좌표의 단위는 타일 격자다.
type Features = dict[Layer, np.ndarray]

# (받은 타일의 레이어, 분류) → 그릴 레이어. 여기 없는 도형은 그리지 않는다.
# 분류는 https://openmaptiles.org/schema/ 의 class, 경계는 OSM 의 행정 등급이다.
# 물은 분류와 관계없이 모두 그리므로 find_layer 에서 따로 처리한다.
LAYERS = {
    ("landcover", "wood"): Layer.WOOD,
    ("waterway", "river"): Layer.RIVER,
    ("boundary", 2): Layer.PROVINCE_BOUNDARY,  # 국경
    ("boundary", 4): Layer.PROVINCE_BOUNDARY,  # 시·도
    ("boundary", 6): Layer.DISTRICT_BOUNDARY,  # 시·군·구
    ("boundary", 7): Layer.DISTRICT_BOUNDARY,  # 일반구
    ("boundary", 8): Layer.TOWN_BOUNDARY,  # 읍·면·동
    ("transportation", "rail"): Layer.RAIL,
    ("transportation", "tertiary"): Layer.TERTIARY_ROAD,
    ("transportation", "secondary"): Layer.SECONDARY_ROAD,
    ("transportation", "primary"): Layer.PRIMARY_ROAD,
    ("transportation", "trunk"): Layer.TRUNK_ROAD,
    ("transportation", "motorway"): Layer.MOTORWAY,
}
# 이 속성이 붙은 도형도 그리지 않는다. 해상 경계, 나들목의 연결로, 철도 측선이다.
SKIPPED_PROPERTIES = ("maritime", "ramp", "service")


@dataclass(frozen=True)
class Precision:
    """도형을 단순하게 만드는 정도. 길이의 단위는 타일 격자다.

    값이 클수록 파일이 작아지고 모양은 거칠어진다.
    """

    # 원래 선에서 벗어나도 되는 거리
    tolerance: float
    # 이보다 좁은 면은 뺀다.
    min_area: float = 0


# 여기 없는 레이어는 그 줌에서 그리지 않는다.
OUTER_PRECISIONS = {Layer.WATER: Precision(tolerance=1, min_area=12.5)}
FAR_PRECISIONS = {
    Layer.WATER: Precision(tolerance=3, min_area=56.25),
    Layer.WOOD: Precision(tolerance=4, min_area=875),
    Layer.RIVER: Precision(tolerance=2),
    Layer.PROVINCE_BOUNDARY: Precision(tolerance=2),
    Layer.TRUNK_ROAD: Precision(tolerance=2),
    Layer.MOTORWAY: Precision(tolerance=2),
}
NEAR_PRECISIONS = {
    **dict.fromkeys(Layer, Precision(tolerance=1)),
    Layer.WATER: Precision(tolerance=2.2, min_area=31.25),
    Layer.WOOD: Precision(tolerance=7, min_area=1625),
}

# 받은 타일 한 변의 격자 수
SOURCE_GRID = 4096
# 이웃 타일과 이어져 보이게 타일 밖까지 남기는 폭
TILE_BLEED = 15
TILE_AREA = shapely.box(
    -TILE_BLEED, -TILE_BLEED, TILE_GRID + TILE_BLEED, TILE_GRID + TILE_BLEED
)

MIN_AREA_POINTS = 3
MIN_LINE_POINTS = 2


def read_features(tile_data: bytes) -> Features:
    """지도에 그릴 도형을 레이어마다 묶고 타일 밖을 자른다."""
    geometries_by_layer = defaultdict(list)
    for layer, geometry in list_drawn_geometries(tile_data):
        geometries_by_layer[layer].append(geometry)
    return {
        layer: fit_to_tile(geometries)
        for layer, geometries in geometries_by_layer.items()
    }


def list_drawn_geometries(tile_data: bytes) -> Iterator[tuple[Layer, shapely.Geometry]]:
    """지도에 그릴 도형과 그 레이어."""
    source_layers = mapbox_vector_tile.decode(
        tile_data, default_options={"y_coord_down": True}
    )
    for name, source_layer in source_layers.items():
        for feature in source_layer["features"]:
            layer = find_layer(name, feature["properties"])
            if layer is not None:
                yield layer, to_geometry(feature["geometry"])


def find_layer(source_layer: str, properties: Mapping) -> Layer | None:
    """도형을 그릴 레이어. 그리지 않는 도형이면 None."""
    if any(properties.get(name) for name in SKIPPED_PROPERTIES):
        return None
    if source_layer == "water":
        return Layer.WATER
    category = properties.get("admin_level", properties.get("class"))
    return LAYERS.get((source_layer, category))


def fit_to_tile(geometries: Sequence[shapely.Geometry]) -> np.ndarray:
    """좌표의 단위를 바꾸고 타일 밖을 자른다."""
    scale = TILE_GRID / SOURCE_GRID
    scaled = shapely.transform(geometries, lambda points: points * scale)
    # 좌표가 정수라 변끼리 교차하는 면이 있을 수 있다. 고치지 않으면 자를 수 없다.
    return shapely.intersection(shapely.make_valid(scaled), TILE_AREA)


def keep_domestic(features: Features, korea: shapely.Geometry) -> Features:
    """물을 뺀 레이어에서 한국 밖을 자른다. korea 의 좌표도 타일 격자여야 한다."""
    return {
        layer: geometries
        if layer == Layer.WATER
        else shapely.intersection(geometries, korea)
        for layer, geometries in features.items()
    }


def simplify_features(
    features: Features, precisions: Mapping[Layer, Precision]
) -> dict[Layer, list[Shape]]:
    """레이어마다 정해진 정밀도로 단순하게 만든다. 남은 도형이 없는 레이어는 뺀다."""
    layers = {
        layer: to_shapes(layer, simplify_geometries(features[layer], precision))
        for layer, precision in precisions.items()
        if layer in features
    }
    return {layer: shapes for layer, shapes in layers.items() if shapes}


def simplify_geometries(geometries: np.ndarray, precision: Precision) -> np.ndarray:
    """굴곡을 줄이고 좁은 면을 뺀 뒤, 묶인 도형을 낱개로 나눈다."""
    # 위상을 지키지 않는 방식이 빠르고 결과도 작다.
    simplified = shapely.simplify(
        geometries, precision.tolerance, preserve_topology=False
    )
    is_wide = shapely.area(simplified) >= precision.min_area
    # 굴곡을 줄이다가 면이 갈라지면 묶음 안에 묶음이 생기므로 두 번 나눈다.
    return shapely.get_parts(shapely.get_parts(simplified[is_wide]))


def to_shapes(layer: Layer, parts: np.ndarray) -> list[Shape]:
    """좌표를 정수로 바꾸고, 작아서 모양이 남지 않는 도형을 뺀다."""
    if layer in AREA_LAYERS:
        # 타일의 변에 닿기만 한 면을 자르면 선이나 점이 남는다.
        shapes = [to_area(part) for part in parts if part.geom_type == "Polygon"]
    else:
        shapes = [to_line(part) for part in parts]
    return [shape for shape in shapes if shape]


def to_area(polygon: shapely.Polygon) -> Shape:
    """외곽선과 구멍. 뭉개진 링은 빼고, 외곽선이 뭉개지면 면 전체를 뺀다."""
    outline, *holes = (
        # 마지막 점은 시작점과 같다.
        to_ring(boundary)[:-1]
        for boundary in (polygon.exterior, *polygon.interiors)
    )
    if len(outline) < MIN_AREA_POINTS:
        return []
    return [outline, *(hole for hole in holes if len(hole) >= MIN_AREA_POINTS)]


def to_line(line: shapely.LineString) -> Shape:
    """선 하나. 점으로 뭉개지면 뺀다."""
    ring = to_ring(line)
    return [ring] if len(ring) >= MIN_LINE_POINTS else []


def to_ring(line: shapely.LineString) -> Ring:
    """가까운 격자점으로 옮기고, 같은 점이 이어지면 하나만 남긴다."""
    points = np.rint(shapely.get_coordinates(line)).astype(int).tolist()
    return [tuple(point) for point, _ in groupby(points)]
