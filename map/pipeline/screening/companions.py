"""소유자가 인계한 동물과 함께 입소한 어미·새끼를 찾는다.

새끼의 공고에는 '어미와 같이 입소'라고만 적혀 있어 한 건만 보고는 알 수 없다.
"""

import re
from collections import defaultdict
from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from datetime import date
from typing import Self

from ..api_rows import NoticeRow
from .matching import Rule, verbose
from .text import join_fields

MAX_DAYS_APART = 3
MAX_NOTICES_APART = 15

TOGETHER_RULE = Rule(
    "litter",
    verbose(
        r"""
        (?:함께|같이|동시|동반)\s*(?:입소|구조|포획|발견|들어|유기|인계|보호)
        |(?:의|번)\s*(?:자견|자묘|새끼)|(?:어미|엄마|모견|모묘)(?:와|랑|하고)
        """
    ),
    catches=(
        *("어미와 같이 입소", "함께 구조", "같이 포획", "함께 발견", "같이 들어옴"),
        *("동반 유기", "동시 인계", "함께 보호중", "100번 새끼", "100번의 자견"),
        *("100번 자묘", "어미와 옴", "엄마랑 옴", "모견하고 옴", "모묘와 옴"),
    ),
    ignores=("새끼 2마리", "어미 추정"),
)


@dataclass(frozen=True)
class Arrival:
    """입소한 보호소, 장소, 날짜와 순서."""

    shelter: str
    place: str
    day: int
    sequence: int
    mentions_companions: bool

    @classmethod
    def from_row(cls, row: NoticeRow) -> Self:
        """공고번호의 마지막 숫자를 입소 순서로 본다."""
        numbers = re.findall(r"\d+", row.get("noticeNo") or "")
        return cls(
            shelter=row.get("careRegNo") or row.get("careNm") or "",
            place=re.sub(r"\s", "", row.get("happenPlace") or ""),
            day=_day_number(row.get("happenDt")),
            sequence=int(numbers[-1]) if numbers else 0,
            mentions_companions=TOGETHER_RULE.matches(join_fields(row)),
        )

    def came_with(self, surrendered: Self) -> bool:
        """같은 곳에서 온 동물 중 함께 왔다고 적힌 것만 동반 입소로 본다."""
        if not self._is_close_to(surrendered):
            return False
        # 읍·면 이름만 적힌 장소는 다른 동물과 우연히 겹칠 수 있다.
        is_same_address = any(letter.isdigit() for letter in self.place)
        return self.mentions_companions or (
            is_same_address and surrendered.mentions_companions
        )

    def _is_close_to(self, other: Self) -> bool:
        return (
            (self.shelter, self.place) == (other.shelter, other.place)
            and abs(self.day - other.day) <= MAX_DAYS_APART
            and abs(self.sequence - other.sequence) <= MAX_NOTICES_APART
        )


def find_companions(
    rows: Iterable[NoticeRow], surrendered_rows: Iterable[NoticeRow]
) -> Iterator[NoticeRow]:
    """rows 중에서 소유자가 인계한 동물과 함께 입소한 공고."""
    surrendered_by_shelter = defaultdict(list)
    for arrival in map(Arrival.from_row, surrendered_rows):
        surrendered_by_shelter[arrival.shelter].append(arrival)
    for row in rows:
        arrival = Arrival.from_row(row)
        if any(map(arrival.came_with, surrendered_by_shelter[arrival.shelter])):
            yield row


def _day_number(text: str | None) -> int:
    """날짜를 읽을 수 없으면 0."""
    try:
        return date.fromisoformat((text or "")[:8]).toordinal()
    except ValueError:
        return 0
