"""경도와 위도."""

from decimal import ROUND_HALF_UP, Decimal

# 경도, 위도 순서
type Position = tuple[float, float]

# 소수 4자리. 약 10m
COORDINATE_UNIT = Decimal("0.0001")


def round_position(x: float, y: float) -> Position:
    """화면이 쓰는 자릿수까지 반올림한다."""
    return round_degrees(x), round_degrees(y)


def round_degrees(degrees: float) -> float:
    """정확히 절반이면 올린다."""
    # 내장 round 는 절반을 짝수 쪽으로 맞추고, numpy 실수에서는 끝자리가 달라진다.
    return float(Decimal(degrees).quantize(COORDINATE_UNIT, ROUND_HALF_UP))
