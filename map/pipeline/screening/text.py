"""공고의 자유 입력 문구를 읽고 정리한다."""

import re

from ..api_rows import NoticeRow

# 판정에 쓰는 칸. healthChk 는 검사 항목일 뿐 양성 여부가 아니어서 뺀다.
JUDGED_FIELDS = ("specialMark", "etcBigo", "sfeSoci", "sfeHealth")

WRITTEN_CONTENT = re.compile("[0-9A-Za-z가-힣]")
EMPTY_PARENTHESES = re.compile(r"\(\s*\)")
# 낱말을 지운 자리에 홀로 남은 공백. ' ,', ' )', '아파트 에서'
ORPHAN_SPACE = re.compile(r"\s+(?=[,./)]|에서?(?:\s|$))")
EDGE_MARKS = re.compile(r"^[\s,./;:·-]+|[\s,/;:·-]+$")


def join_fields(row: NoticeRow) -> str:
    """판정에 쓰는 칸을 한 문구로 잇는다."""
    texts = (one_line(row.get(field)) for field in JUDGED_FIELDS)
    return " / ".join(text for text in texts if has_content(text))


def has_content(text: str) -> bool:
    """'.'이나 '-'만 적힌 문구는 내용이 없는 것으로 본다."""
    return WRITTEN_CONTENT.search(text) is not None


def one_line(text: str | None) -> str:
    """줄바꿈과 연속된 공백을 한 칸으로 줄인다."""
    return " ".join((text or "").split())


def tidy(text: str) -> str:
    """일부를 지운 문구에 남은 빈 괄호, 공백, 문장부호를 정리한다."""
    text = one_line(EMPTY_PARENTHESES.sub("", text))
    return EDGE_MARKS.sub("", ORPHAN_SPACE.sub("", text))
