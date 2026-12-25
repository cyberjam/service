"""지도 바탕 타일의 이진 형식을 쓴다.

읽는 쪽은 site/static/js/map/tileDecoder.js 이고, 형식 설명도 그 파일에 있다.
형식이나 레이어 번호를 바꾸면 두 파일을 함께 고친다.
"""

import base64
from collections.abc import Iterator, Mapping, Sequence
from enum import IntEnum
from itertools import pairwise

# 타일 한 변의 격자 수
TILE_GRID = 1024
# varint 한 바이트가 담는 값의 범위. 이 이상이면 다음 바이트로 이어진다.
VARINT_RANGE = 128

type Point = tuple[int, int]
type Ring = Sequence[Point]
# 면은 외곽선과 구멍, 선은 링 하나로 이루어진다.
type Shape = Sequence[Ring]


class Layer(IntEnum):
    """타일에 적는 레이어 번호."""

    WATER = 0
    WOOD = 1
    RIVER = 2
    PROVINCE_BOUNDARY = 3
    DISTRICT_BOUNDARY = 4
    TOWN_BOUNDARY = 5
    RAIL = 6
    TERTIARY_ROAD = 7
    SECONDARY_ROAD = 8
    PRIMARY_ROAD = 9
    TRUNK_ROAD = 10
    MOTORWAY = 11


# 면으로 칠하는 레이어. 화면에서 링을 닫으므로 시작점과 같은 마지막 점은 쓰지 않는다.
AREA_LAYERS = (Layer.WATER, Layer.WOOD)


def encode_tile(layers: Mapping[Layer, Sequence[Shape]]) -> str:
    """레이어별 도형을 타일 문자열로 변환한다."""
    data = b"".join(map(to_varint, list_integers(layers)))
    return base64.b64encode(data).decode("ascii")


def list_integers(layers: Mapping[Layer, Sequence[Shape]]) -> Iterator[int]:
    """타일에 적을 정수를 순서대로 나열한다."""
    yield len(layers)
    for layer, shapes in sorted(layers.items()):
        yield layer
        yield len(shapes)
        for rings in shapes:
            yield len(rings)
            for ring in rings:
                yield len(ring)
                yield from list_increments(ring)


def list_increments(ring: Ring) -> Iterator[int]:
    """앞의 점에서 움직인 거리. 첫 점은 원점에서 움직인 것으로 본다."""
    for (previous_x, previous_y), (x, y) in pairwise([(0, 0), *ring]):
        yield to_zigzag(x - previous_x)
        yield to_zigzag(y - previous_y)


def to_zigzag(value: int) -> int:
    """0, -1, 1, -2, 2 를 0, 1, 2, 3, 4 로 바꾼다. 작은 음수도 한 바이트에 들어간다."""
    return 2 * value if value >= 0 else -2 * value - 1


def to_varint(value: int) -> bytes:
    """7비트씩 나눠 낮은 자리부터 쓴다. 뒤에 이어지는 바이트가 있으면 128 을 더한다."""
    encoded = bytearray()
    while value >= VARINT_RANGE:
        encoded.append(value % VARINT_RANGE + VARINT_RANGE)
        value //= VARINT_RANGE
    encoded.append(value)
    return bytes(encoded)
