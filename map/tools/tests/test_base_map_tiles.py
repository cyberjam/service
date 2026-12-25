"""타일을 고르고 묶어 파일로 쓰는 과정을 가상의 나라로 확인한다.

무거운 패키지는 tools/requirements.txt 에만 있으므로 설치하지 않은 곳에서는 건너뛴다.
"""

import base64

import pytest

gpd = pytest.importorskip("geopandas")
mapbox_vector_tile = pytest.importorskip("mapbox_vector_tile")
pytest.importorskip("duckdb")

import shapely

from pipeline.site_builder import SITE_DIR, read_json
from tools.base_map_tiles import __main__ as base_map_tiles
from tools.base_map_tiles.web_tile import Tile

READER_PATH = SITE_DIR / "static" / "js" / "map" / "tileSource.js"

# 넓은 타일 218_98 과 218_99 에 걸친 땅
LAND = shapely.box(126.9, 37.6, 127.1, 37.8)
# 218_99 에 있는 역
STATION_LABEL = ["시청역", 126.9772, 37.5657, 3]


class FakeServer:
    """어느 타일을 요청해도 숲과 물로 덮인 타일을 준다."""

    def read_tile(self, tile: Tile) -> bytes:
        whole_tile = shapely.box(0, 0, 4096, 4096)
        layers = [
            {
                "name": name,
                "features": [{"geometry": whole_tile, "properties": {"class": kind}}],
            }
            for name, kind in [("landcover", "wood"), ("water", "lake")]
        ]
        return mapbox_vector_tile.encode(layers)


class FakeSources:
    """시·도 경계만 있는 원자료."""

    def read_boundaries(self, level: str) -> gpd.GeoDataFrame:
        assert level == "sido"
        return to_provinces(LAND)


def to_provinces(land: shapely.Geometry) -> gpd.GeoDataFrame:
    return gpd.GeoDataFrame(geometry=[land], crs="EPSG:4326")


def count_layers(tile: str) -> int:
    """타일의 첫 바이트는 레이어 수다."""
    return base64.b64decode(tile)[0]


@pytest.fixture
def output(tmp_path, monkeypatch):
    """새로 만든 지도 바탕 폴더. 만들기 전에는 이번에 쓰지 않는 묶음이 있었다."""
    (tmp_path / "near").mkdir()
    (tmp_path / "near" / "1_1.json").write_text("{}", encoding="utf-8")
    monkeypatch.setattr(
        base_map_tiles, "make_near_labels", lambda sources: [STATION_LABEL]
    )
    base_map_tiles.build(FakeServer(), FakeSources(), tmp_path)
    return tmp_path


@pytest.mark.parametrize("name", ["OUTER_ZOOM", "FAR_ZOOM", "NEAR_ZOOM"])
def test_zoom_matches_the_reader(name):
    zoom = getattr(base_map_tiles, name)
    assert f"const {name} = {zoom};" in READER_PATH.read_text(encoding="utf-8")


@pytest.mark.parametrize(
    ("longitude", "names"),
    # 1746_793 의 왼쪽 변은 동경 126.914도다.
    [(127.0, ["1746_793"]), (126.92, ["1745_793", "1746_793"])],
)
def test_tiles_close_to_land_are_included(longitude, names):
    island = shapely.Point(longitude, 37.5).buffer(0.001)
    tiles = base_map_tiles.find_land_tiles(to_provinces(island).geometry)
    assert [tile.name for tile in tiles] == names


def test_forest_is_drawn_only_in_korea(output):
    far_tiles = read_json(output / "far.json")
    assert count_layers(far_tiles["218_99"]) == 2
    assert count_layers(far_tiles["222_103"]) == 1


def test_outer_tiles_have_a_prefix_and_only_water(output):
    far_tiles = read_json(output / "far.json")
    outer_names = [name for name in far_tiles if name.startswith("o")]
    assert "o54_24" in outer_names
    assert {count_layers(far_tiles[name]) for name in outer_names} == {1}


def test_near_tiles_are_bundled_by_far_tile(output):
    bundles = {path.stem: read_json(path) for path in (output / "near").iterdir()}
    assert bundles.keys() == {"218_98", "218_99"}
    assert bundles["218_98"]["names"] == []
    assert bundles["218_99"]["names"] == [STATION_LABEL]
    for name, bundle in bundles.items():
        tiles = [Tile(11, *map(int, tile.split("_"))) for tile in bundle["tiles"]]
        assert {tile.ancestor(8).name for tile in tiles} == {name}
