"""검수 규칙의 형식과 사람을 가리키는 표현."""

import re
from collections.abc import Iterable
from dataclasses import dataclass
from typing import NamedTuple


def any_of(words: Iterable[str]) -> str:
    """낱말 중 하나와 일치하는 정규식 조각."""
    return f"(?:{'|'.join(words)})"


def verbose(pattern: str) -> re.Pattern[str]:
    """띄어쓰기와 줄바꿈을 무시하는 정규식. 원문의 공백은 \\s 로 적는다."""
    return re.compile(pattern, re.VERBOSE)


class Match(NamedTuple):
    """맞은 규칙의 이유와, 문구에서 규칙에 맞은 부분."""

    reason: str
    words: str


@dataclass(frozen=True)
class Rule:
    """문구를 찾는 규칙 하나.

    catches 는 잡아야 하는 문구, ignores 는 같은 표의 어느 규칙도 잡지 않아야 하는
    문구다. 모두 지어낸 것이고, 테스트가 그대로 확인한다.
    """

    reason: str
    pattern: re.Pattern[str]
    catches: tuple[str, ...]
    ignores: tuple[str, ...] = ()

    def matches(self, text: str) -> bool:
        return self.pattern.search(text) is not None

    def remove_from(self, text: str) -> str:
        return self.pattern.sub(" ", text)


def find_matches(rules: Iterable[Rule], text: str) -> list[Match]:
    """맞은 규칙마다 처음 맞은 부분."""
    found = [(rule.reason, rule.pattern.search(text)) for rule in rules]
    return [Match(reason, match[0]) for reason, match in found if match]


# '애교의 소유자', '삐죽털 소유자'처럼 특징을 말하는 '소유자'는 사람이 아니다.
OWNER_WORDS = (
    *("주인(?!공)", "보호자", "견주", "묘주"),
    r"(?<![의털])(?<![의털]\s)소유[자주]",
)
OWNER = rf"{any_of(OWNER_WORDS)}(?:분|님)*+"
RELATIVE = any_of(
    (
        *("할머니", "할아버지", "할머님", "어르신", r"독거\s*노인", "노부부"),
        *("부모님", "모친", "부친", "아버지", "어머니", "아버님", "어머님"),
        *("남편", "아내"),
    )
)

VILLAGE_HEAD = "(?<![가-힣])(?:이장|통장)"
# 신고하거나 구조한 사람. 특이사항에서 이 말이 든 마디는 항상 지운다.
FINDER = any_of(
    (
        *("신고자", "신고인", "민원인", "제보자"),
        *("발견자", "목격자", "습득자", "구조자"),
        *("사장님", "점주(?![차변])", rf"{VILLAGE_HEAD}(?=님|이\s|께서)"),
    )
)
# 동물을 맡아 둘 수 있는 사람. '주민 신고'처럼 흔한 말도 있어, 그 사람의 집이나 보호가
# 이어서 적힌 경우에만 특이사항의 그 마디와 발견 장소의 번지를 지운다.
KEEPER_WORDS = (FINDER, VILLAGE_HEAD, "주민", "캣맘", "캣대디")
KEEPER = rf"{any_of(KEEPER_WORDS)}(?:분|님|들|네)*(?:이|가|께서|의)?\s*"
KEEPER_HOME = rf"{KEEPER}(?:집|주택|댁|자택|거주)"
KEPT_BY_KEEPER = rf"{KEEPER}(?:임시로?\s*)?(?:보호(?!소|센터)|임보)"
