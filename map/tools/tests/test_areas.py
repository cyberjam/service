"""구역과 지점을 견주는 계산을 가상의 네모난 구역으로 확인한다.

무거운 패키지는 tools/requirements.txt 에만 있으므로 설치하지 않은 곳에서는 건너뛴다.
"""

import pytest

gpd = pytest.importorskip("geopandas")

import pandas as pd
import shapely

from tools.areas import find_center, join_areas

# 가운데 1도가 겹치는 두 구역
AREAS = gpd.GeoDataFrame(
    {"town": ["서쪽", "동쪽"]},
    geometry=[shapely.box(0, 0, 2, 1), shapely.box(1, 0, 3, 1)],
    crs="EPSG:4326",
)


def test_points_get_the_columns_of_their_areas():
    points = pd.DataFrame({"name": ["가", "나", "다"], "x": [0.5, 1.5, 9], "y": 0.5})
    located = join_areas(points, AREAS)
    assert located.columns.tolist() == ["name", "x", "y", "town"]
    # 겹친 곳의 지점은 두 번 나오고, 구역 밖의 지점은 빠진다.
    assert [*zip(located["name"], located["town"], strict=True)] == [
        ("가", "서쪽"),
        ("나", "서쪽"),
        ("나", "동쪽"),
    ]


def test_center_is_the_centroid():
    triangle = shapely.Polygon([(0, 0), (3, 0), (0, 3)])
    assert find_center(triangle).equals_exact(shapely.Point(1, 1), 1e-9)


def test_center_stays_inside_a_curved_shape():
    bay = shapely.box(0, 0, 3, 3) - shapely.box(1, 1, 3, 2)
    assert not bay.contains(bay.centroid)
    assert bay.contains(find_center(bay))
