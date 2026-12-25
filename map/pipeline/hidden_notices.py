"""숨김 요청을 받은 공고를 찾아 수집 결과에서 뺀다. 요청은 hidden_notices.txt 에 적는다."""

import re
from collections.abc import Collection
from dataclasses import replace
from pathlib import Path

from .api_rows import NoticeRow
from .public_api import Snapshot

HIDDEN_NOTICES_PATH = Path(__file__).with_suffix(".txt")
COMMENT_MARK = "#"
NOTICE_ID = re.compile(r"\d{15}")


def read_requests(path: Path) -> frozenset[str]:
    """요청받은 공고번호나 공고 id. 파일이 없으면 요청도 없다."""
    if not path.exists():
        return frozenset()
    lines = path.read_text(encoding="utf-8").splitlines()
    entries = (line.partition(COMMENT_MARK)[0].strip() for line in lines)
    return frozenset(entry for entry in entries if entry)


def find_requested_ids(
    rows: list[NoticeRow], requests: frozenset[str]
) -> frozenset[str]:
    """숨길 공고의 id. 공고번호로 받은 요청은 수집한 공고에서 id 를 찾는다.

    id 로 받은 요청은 공식 목록에서 이미 내려간 공고라도 포함해, 보관 중인 사진까지
    지울 수 있게 한다.
    """
    found_ids = {row["desertionNo"] for row in rows if row["noticeNo"] in requests}
    written_ids = {entry for entry in requests if NOTICE_ID.fullmatch(entry)}
    return frozenset(found_ids | written_ids)


def exclude_notices(snapshot: Snapshot, notice_ids: Collection[str]) -> Snapshot:
    """해당 공고를 처음부터 수집하지 않은 것으로 다룬다."""
    remaining_rows = [
        row for row in snapshot.rows if row["desertionNo"] not in notice_ids
    ]
    return replace(snapshot, rows=remaining_rows)
