"""구역의 모양과 지점의 위치를 견주는 계산."""

import geopandas as gpd
import pandas as pd
import shapely


def join_areas(points: pd.DataFrame, areas: gpd.GeoDataFrame) -> pd.DataFrame:
    """지점(x, y)마다 그곳을 포함하는 구역의 열을 붙인다. 구역 밖의 지점은 빠진다."""
    geometry = gpd.points_from_xy(points["x"], points["y"], crs=areas.crs)
    located = gpd.sjoin(
        gpd.GeoDataFrame(points, geometry=geometry), areas, predicate="within"
    )
    return pd.DataFrame(located.drop(columns=["geometry", "index_right"]))


def find_center(shape: shapely.Geometry) -> shapely.Point:
    """무게중심. 도형 밖이면 도형 안의 한 점을 쓴다."""
    center = shape.centroid
    return center if shape.contains(center) else shape.representative_point()
