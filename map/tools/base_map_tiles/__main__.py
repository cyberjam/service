"""지도 바탕을 다시 만든다. 도로나 행정구역 경계가 바뀌었을 때 실행한다.

실행: cd map && python -m tools.base_map_tiles <원자료를 받을 폴더>

- far.json: 넓은 타일(줌 8), 한국 바깥 타일(줌 6)
- near/<묶음>.json: 상세 타일(줌 11), 그 구역의 역과 마을 이름

줌과 파일 구성은 읽는 쪽인 site/static/js/map/tileSource.js 와 같아야 한다.
near/ 의 파일 목록은 regions.json 에도 있으므로 이어서 tools.place_names 를 실행한다.
"""

import shutil
from collections import defaultdict
from collections.abc import Iterable, Mapping
from pathlib import Path

import geopandas as gpd
import shapely

from pipeline.site_builder import write_json
from tools.command_line import BASE_DIRECTORY, read_folders
from tools.downloads import Downloads
from tools.place_names import make_near_labels
from tools.sources import Sources

from .encoding import Layer, encode_tile
from .features import (
    FAR_PRECISIONS,
    NEAR_PRECISIONS,
    OUTER_PRECISIONS,
    Precision,
    keep_domestic,
    read_features,
    simplify_features,
)
from .openfreemap import OpenFreeMap
from .web_tile import Tile, cover, to_world

OUTER_ZOOM = 6
FAR_ZOOM = 8
NEAR_ZOOM = 11
# 한국 바깥 타일도 far.json 에 넣으므로 이름 앞에 붙여 구분한다.
OUTER_PREFIX = "o"

# 타일을 만드는 범위. 서·남·동·북쪽 끝의 경도와 위도다. 이 밖은 바다로 칠해진다.
OUTER_BOUNDS = (110, 30, 145, 45)
# 한국과 그 둘레. 이 밖은 한국 바깥 타일로 그린다.
FAR_BOUNDS = (123, 32, 133, 39)

# 상세 타일은 육지에서 약 2km 안에 걸치는 것만 만든다.
NEAR_MARGIN_DEGREES = 0.02
# 넓은 타일에는 한국에서 약 6km 밖의 숲, 도로, 경계를 넣지 않는다.
FAR_MARGIN_DEGREES = 0.06
# 그 영역의 굴곡을 약 400m 까지 줄여 도형을 자르는 시간을 아낀다.
FAR_TOLERANCE_DEGREES = 0.004


def main() -> None:
    """명령줄 인수를 읽고 지도 바탕을 만든다."""
    folders = read_folders("지도 바탕을 다시 만든다", BASE_DIRECTORY)
    downloads = Downloads(folders.downloads)
    build(OpenFreeMap(downloads), Sources(downloads), folders.output)


def build(server: OpenFreeMap, sources: Sources, output: Path) -> None:
    """far.json 과 near/ 를 쓴다."""
    provinces = sources.read_boundaries("sido").geometry
    labels = group_labels(make_near_labels(sources))
    outer_tiles = make_outer_tiles(server)
    far_tiles = make_far_tiles(server, provinces)
    bundles = make_near_bundles(server, provinces)
    write_json(output / "far.json", {**far_tiles, **outer_tiles})
    write_bundles(output / "near", bundles, labels)
    near_count = sum(map(len, bundles.values()))
    print(
        f"한국 바깥 타일 {len(outer_tiles)}장, 넓은 타일 {len(far_tiles)}장, "
        f"상세 타일 {near_count}장({len(bundles)}묶음)"
    )


def make_outer_tiles(server: OpenFreeMap) -> dict[str, str]:
    """한국 바깥 타일. 땅과 물만 구분한다."""
    return {
        OUTER_PREFIX + tile.name: convert_tile(server.read_tile(tile), OUTER_PRECISIONS)
        for tile in cover(OUTER_BOUNDS, OUTER_ZOOM)
    }


def make_far_tiles(server: OpenFreeMap, provinces: gpd.GeoSeries) -> dict[str, str]:
    """넓은 타일."""
    land = provinces.simplify(FAR_TOLERANCE_DEGREES).union_all()
    korea = shapely.transform(land.buffer(FAR_MARGIN_DEGREES), to_world)
    return {
        tile.name: convert_far_tile(
            server.read_tile(tile), shapely.transform(korea, tile.to_grid)
        )
        for tile in cover(FAR_BOUNDS, FAR_ZOOM)
    }


def make_near_bundles(
    server: OpenFreeMap, provinces: gpd.GeoSeries
) -> dict[str, dict[str, str]]:
    """상세 타일의 묶음. 넓은 타일 하나를 덮는 상세 타일을 한 파일에 넣는다."""
    bundles = defaultdict(dict)
    for tile in find_land_tiles(provinces):
        bundle = bundles[tile.ancestor(FAR_ZOOM).name]
        bundle[tile.name] = convert_tile(server.read_tile(tile), NEAR_PRECISIONS)
    return dict(bundles)


def group_labels(labels: Iterable[list]) -> dict[str, list[list]]:
    """역과 마을의 글자를 묶음마다 나눈다. 묶음의 이름은 그 위치의 넓은 타일과 같다."""
    groups = defaultdict(list)
    for label in labels:
        _, longitude, latitude, _ = label
        groups[Tile.containing(longitude, latitude, FAR_ZOOM).name].append(label)
    return dict(groups)


def convert_tile(tile_data: bytes, precisions: Mapping[Layer, Precision]) -> str:
    """받은 타일을 화면이 읽는 문자열로 바꾼다."""
    return encode_tile(simplify_features(read_features(tile_data), precisions))


def convert_far_tile(tile_data: bytes, korea: shapely.Geometry) -> str:
    """한국 밖에는 땅과 물만 남기고 바꾼다. korea 의 좌표는 이 타일의 격자다."""
    features = keep_domestic(read_features(tile_data), korea)
    return encode_tile(simplify_features(features, FAR_PRECISIONS))


def find_land_tiles(provinces: gpd.GeoSeries) -> list[Tile]:
    """육지에 걸치는 상세 타일."""
    land = provinces.union_all().buffer(NEAR_MARGIN_DEGREES)
    world_land = shapely.transform(land, to_world)
    shapely.prepare(world_land)
    return [
        tile
        for tile in cover(land.bounds, NEAR_ZOOM)
        if world_land.intersects(shapely.box(*tile.world_bounds))
    ]


def write_bundles(
    directory: Path,
    bundles: Mapping[str, dict[str, str]],
    labels: Mapping[str, list[list]],
) -> None:
    """묶음마다 파일 하나를 쓴다."""
    # 이번에 만들지 않은 묶음이 남아 있으면 regions.json 의 목록에 들어간다.
    shutil.rmtree(directory, ignore_errors=True)
    for name, tiles in bundles.items():
        document = {"tiles": tiles, "names": labels.get(name, [])}
        write_json(directory / f"{name}.json", document)


if __name__ == "__main__":
    main()
