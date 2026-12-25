"""그릴 도형을 고르고 줄이는 규칙을 가상 타일로 확인한다.

받은 타일의 좌표는 0~4096, 만드는 타일의 좌표는 0~1024 다.
"""

import pytest

shapely = pytest.importorskip("shapely")
mapbox_vector_tile = pytest.importorskip("mapbox_vector_tile")

import numpy as np

from tools.base_map_tiles.encoding import Layer
from tools.base_map_tiles.features import (
    FAR_PRECISIONS,
    Precision,
    find_layer,
    fit_to_tile,
    keep_domestic,
    read_features,
    simplify_features,
)

WHOLE_TILE = shapely.box(0, 0, 1024, 1024)


def make_tile(**layers: list[tuple[str, dict]]) -> bytes:
    """레이어마다 (도형의 WKT, 속성)을 넣은 벡터 타일."""
    source_layers = [
        {
            "name": name,
            "features": [
                {"geometry": geometry, "properties": properties}
                for geometry, properties in features
            ],
        }
        for name, features in layers.items()
    ]
    return mapbox_vector_tile.encode(
        source_layers, default_options={"y_coord_down": True}
    )


def simplify(layer: Layer, geometries: list, **precision: float) -> list:
    """레이어 하나를 줄인 결과. 정밀도를 적지 않으면 굴곡을 그대로 둔다."""
    precisions = {layer: Precision(**{"tolerance": 0, **precision})}
    features = {layer: np.array(geometries)}
    return simplify_features(features, precisions).get(layer, [])


@pytest.mark.parametrize(
    ("source_layer", "properties", "layer"),
    [
        ("water", {"class": "lake"}, Layer.WATER),
        ("landcover", {"class": "wood"}, Layer.WOOD),
        ("landcover", {"class": "grass"}, None),
        ("waterway", {"class": "river"}, Layer.RIVER),
        ("waterway", {"class": "stream"}, None),
        ("boundary", {"admin_level": 4, "maritime": 0}, Layer.PROVINCE_BOUNDARY),
        ("boundary", {"admin_level": 4, "maritime": 1}, None),
        ("boundary", {"admin_level": 6}, Layer.DISTRICT_BOUNDARY),
        ("boundary", {"admin_level": 10}, None),
        ("transportation", {"class": "motorway"}, Layer.MOTORWAY),
        ("transportation", {"class": "motorway", "ramp": 1}, None),
        ("transportation", {"class": "motorway_construction"}, None),
        ("transportation", {"class": "rail"}, Layer.RAIL),
        ("transportation", {"class": "rail", "service": "yard"}, None),
        ("building", {}, None),
    ],
)
def test_find_layer(source_layer, properties, layer):
    assert find_layer(source_layer, properties) == layer


def test_features_are_grouped_and_cut_at_the_edge():
    tile = make_tile(
        water=[
            ("POLYGON ((-400 0, 400 0, 400 400, -400 400, -400 0))", {}),
            ("POLYGON ((800 800, 900 800, 900 900, 800 800))", {}),
        ],
        transportation=[("LINESTRING (0 0, 8000 0)", {"class": "trunk"})],
        building=[("POLYGON ((0 0, 40 0, 40 40, 0 0))", {})],
    )
    features = read_features(tile)
    assert features.keys() == {Layer.WATER, Layer.TRUNK_ROAD}
    bounds = [shapely.bounds(water).tolist() for water in features[Layer.WATER]]
    assert bounds == [[-15, 0, 100, 100], [200, 200, 225, 225]]
    assert features[Layer.TRUNK_ROAD][0].equals(shapely.LineString([(0, 0), (1039, 0)]))


def test_self_crossing_area_is_repaired():
    crossing = shapely.Polygon([(0, 0), (400, 400), (400, 0), (0, 400)])
    [repaired] = fit_to_tile([crossing])
    assert repaired.is_valid
    assert repaired.area == 2 * (100 * 50 / 2)


def test_abroad_shows_only_water():
    features = {Layer.WATER: np.array([WHOLE_TILE]), Layer.WOOD: np.array([WHOLE_TILE])}
    domestic = keep_domestic(features, shapely.box(0, 0, 10, 10))
    assert domestic[Layer.WATER][0].area == WHOLE_TILE.area
    assert domestic[Layer.WOOD][0].area == 100


def test_area_is_written_without_the_closing_point():
    lake = shapely.box(0, 0, 90, 90) - shapely.box(30, 30, 60, 60)
    [[outline, hole]] = simplify(Layer.WATER, [lake])
    assert sorted(outline) == [(0, 0), (0, 90), (90, 0), (90, 90)]
    assert sorted(hole) == [(30, 30), (30, 60), (60, 30), (60, 60)]


def test_points_are_rounded_and_repeated_points_are_dropped():
    line = shapely.LineString([(0.4, 0), (1.6, 0), (2.4, 0.4), (9, 0)])
    assert simplify(Layer.RIVER, [line]) == [[[(0, 0), (2, 0), (9, 0)]]]


def test_small_bends_are_straightened():
    line = shapely.LineString([(0, 0), (50, 1), (100, 0)])
    assert simplify(Layer.RIVER, [line], tolerance=2) == [[[(0, 0), (100, 0)]]]


def test_small_areas_are_dropped():
    ponds = [shapely.box(0, 0, 5, 5), shapely.box(0, 0, 10, 10)]
    assert len(simplify(Layer.WATER, ponds, min_area=50)) == 1


@pytest.mark.parametrize(
    ("layer", "geometry"),
    [
        (Layer.WATER, shapely.box(0, 0, 0.3, 90)),
        (Layer.RIVER, shapely.LineString([(0, 0), (0.3, 0.3)])),
        # 타일의 변에 닿기만 한 면과 선을 자르면 선과 점이 남는다.
        (Layer.WATER, shapely.LineString([(0, 0), (0, 90)])),
        (Layer.RIVER, shapely.Point(0, 0)),
    ],
)
def test_collapsed_geometries_are_dropped(layer, geometry):
    assert simplify(layer, [geometry]) == []


def test_area_torn_while_simplifying_becomes_separate_shapes():
    # 왼쪽 변의 얕은 굴곡을 펴면 오른쪽에서 파고든 꼭짓점 (47, 50)과 엇갈린다.
    notched = shapely.Polygon(
        [(48, 0), (148, 0), (47, 50), (148, 100), (48, 100), (45, 50)]
    )
    edge = shapely.LineString([(200, 0), (300, 0)])
    lake = shapely.GeometryCollection([notched, edge])
    assert len(simplify(Layer.WATER, [lake], tolerance=5)) == 2


def test_layers_without_precision_are_not_drawn():
    line = np.array([shapely.LineString([(0, 0), (100, 0)])])
    features = {Layer.MOTORWAY: line, Layer.RAIL: line}
    assert simplify_features(features, FAR_PRECISIONS).keys() == {Layer.MOTORWAY}
