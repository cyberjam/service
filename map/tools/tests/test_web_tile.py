"""타일의 번호와 좌표 계산을 서울시청 위치로 확인한다."""

import numpy as np
import pytest

from tools.base_map_tiles.web_tile import Tile, cover, to_world

SEOUL_CITY_HALL = (126.978, 37.5665)
FAR_TILE = Tile(8, 218, 99)
NEAR_TILE = Tile(11, 1746, 793)


def test_tile_contains_position():
    assert Tile.containing(*SEOUL_CITY_HALL, 8) == FAR_TILE
    assert Tile.containing(*SEOUL_CITY_HALL, 11) == NEAR_TILE


def test_ancestor_contains_the_tile():
    assert NEAR_TILE.ancestor(8) == FAR_TILE
    assert NEAR_TILE.ancestor(11) == NEAR_TILE


def test_grid_starts_at_the_top_left_corner():
    left, top, right, bottom = NEAR_TILE.world_bounds
    grid = NEAR_TILE.to_grid(np.array([[left, top], [right, bottom]]))
    assert grid == pytest.approx(np.array([[0, 0], [1024, 1024]]))


def test_world_starts_at_the_north_west():
    world = to_world(np.array([[-180, 85.0511288], [0, 0], [180, -85.0511288]]))
    assert world == pytest.approx(np.array([[0, 0], [0.5, 0.5], [1, 1]]), abs=1e-6)


def test_cover_includes_partly_covered_tiles():
    longitude, latitude = SEOUL_CITY_HALL
    bounds = (longitude, latitude - 1, longitude + 1, latitude)
    names = [tile.name for tile in cover(bounds, 8)]
    assert names == ["218_99", "218_100", "219_99", "219_100"]
