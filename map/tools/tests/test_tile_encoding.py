"""타일의 이진 형식과, 읽는 쪽인 tileDecoder.js 와 같은 번호를 쓰는지 확인한다."""

import base64
import re

import pytest

from pipeline.site_builder import SITE_DIR
from tools.base_map_tiles.encoding import (
    AREA_LAYERS,
    TILE_GRID,
    Layer,
    encode_tile,
    to_varint,
    to_zigzag,
)

DECODER_PATH = SITE_DIR / "static" / "js" / "map" / "tileDecoder.js"


@pytest.fixture(scope="module")
def decoder_source() -> str:
    return DECODER_PATH.read_text(encoding="utf-8")


def read_bytes(tile: str) -> list[int]:
    return [*base64.b64decode(tile)]


def test_layer_numbers_match_the_decoder(decoder_source):
    numbers = re.findall(r"^  ([A-Z_]+): (\d+),$", decoder_source, re.MULTILINE)
    assert {name: int(number) for name, number in numbers} == Layer.__members__


def test_area_layers_match_the_decoder(decoder_source):
    names = re.search(r"AREA_LAYERS = \[(.+)\];", decoder_source)[1]
    assert names == ", ".join(f"LAYER.{layer.name}" for layer in AREA_LAYERS)


def test_grid_matches_the_decoder(decoder_source):
    assert f"TILE_GRID = {TILE_GRID};" in decoder_source


def test_line_is_written_as_increments():
    line = [(10, 20), (310, 15), (309, 15)]
    header = [1, Layer.MOTORWAY, 1, 1, 3]
    increments = [20, 40, *to_varint(600), 9, 1, 0]
    assert read_bytes(encode_tile({Layer.MOTORWAY: [[line]]})) == header + increments


def test_layers_are_sorted_by_number():
    lake = [[(0, 0), (4, 0), (0, 4)], [(1, 1), (2, 1), (1, 2)]]
    river = [[(0, 0), (1, 0)]]
    tile = encode_tile({Layer.RIVER: [river], Layer.WATER: [lake]})
    outline, hole = [3, 0, 0, 8, 0, 7, 8], [3, 2, 2, 2, 0, 1, 2]
    water = [Layer.WATER, 1, 2, *outline, *hole]
    assert read_bytes(tile) == [2, *water, Layer.RIVER, 1, 1, 2, 0, 0, 2, 0]


def test_tile_without_shapes():
    assert read_bytes(encode_tile({})) == [0]


@pytest.mark.parametrize(
    ("value", "encoded"), [(0, 0), (-1, 1), (1, 2), (-2, 3), (2, 4)]
)
def test_zigzag(value, encoded):
    assert to_zigzag(value) == encoded


@pytest.mark.parametrize(
    ("value", "encoded"),
    [(0, [0]), (127, [127]), (128, [128, 1]), (300, [172, 2]), (16384, [128, 128, 1])],
)
def test_varint(value, encoded):
    assert [*to_varint(value)] == encoded
