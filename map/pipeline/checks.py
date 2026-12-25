"""배포하기 전에 사이트 출력물을 점검한다.

점검 결과는 공개 저장소의 실행 기록에 남으므로 문제가 된 문구나 인증키를 적지 않고
공고 id 와 파일 이름만 적는다.
"""

import re
from collections.abc import Iterator, Sequence
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Self
from urllib.parse import quote, unquote

from .notices import COLLECTED_AT_FORMAT
from .public_api import KST
from .site_builder import BUILD_FILE, CORE_FILE, MORE_FILE, read_json

MINIMUM_SHOWN_COUNT = 500
MAX_DECREASE_RATIO = 0.4
MAX_COLLECTION_AGE = timedelta(hours=3)

BYTES_PER_MB = 1_000_000
# GitHub Pages 의 한도 1GB 보다 조금 낮게 잡는다
MAX_SITE_MB = 950

# 백령도, 마라도, 고성, 독도를 모두 포함하는 범위
KOREA_LNG_RANGE = (124.5, 132.0)
KOREA_LAT_RANGE = (33.0, 38.7)

PUBLIC_TEXT_FIELDS = ("remark", "foundPlace")
PERSONAL_DATA = {
    "전화번호": re.compile(r"(?<![\d-])0\d{1,3}[-.)\s]*\d{3,4}[-.\s]*\d{4}(?![\d-])"),
    "주민등록번호": re.compile(r"(?<!\d)\d{6}\s*-\s*[1-8]\d{6}(?!\d)"),
    "이메일": re.compile(r"[\w.+-]+@[\w-]+\.\w+"),
}

MAX_EXAMPLES = 5


class SiteCheckError(RuntimeError):
    """점검에서 찾은 모든 문제."""

    def __init__(self, problems: Sequence[str]) -> None:
        self.problems = list(problems)
        lines = [
            f"사이트 점검에서 문제 {len(self.problems)}건을 찾았습니다.",
            *problems,
        ]
        super().__init__("\n- ".join(lines))


@dataclass(frozen=True)
class CheckCriteria:
    """실행마다 달라지는 점검 기준."""

    api_key: str = field(default="", repr=False)
    previous_meta: dict | None = None
    minimum_shown_count: int = MINIMUM_SHOWN_COUNT
    checked_at: datetime = field(default_factory=lambda: datetime.now(KST))


@dataclass(frozen=True)
class SiteOutput:
    """점검할 출력 폴더와 현재 빌드의 자료."""

    directory: Path
    build: dict
    meta: dict
    notices: list[dict]
    closed: list[dict]

    @classmethod
    def load(cls, directory: Path) -> Self:
        """build.json 이 가리키는 빌드를 읽는다."""
        build = read_json(directory / BUILD_FILE)
        core = read_json(directory / build["dataPath"] / CORE_FILE)
        more = read_json(directory / build["dataPath"] / MORE_FILE)
        return cls(directory, build, core["meta"], core["notices"], more["closed"])

    def files(self) -> list[Path]:
        """이전 빌드의 자료까지 포함한 모든 파일."""
        return [path for path in self.directory.rglob("*") if path.is_file()]


def verify_site(output_dir: Path, criteria: CheckCriteria) -> None:
    """모든 점검을 실행하고, 문제가 있으면 한 번에 모아 SiteCheckError 를 낸다."""
    site = SiteOutput.load(output_dir)
    problems = [problem for check in CHECKS for problem in check(site, criteria)]
    if problems:
        raise SiteCheckError(problems)


def find_low_count(site: SiteOutput, criteria: CheckCriteria) -> Iterator[str]:
    """수집이나 검수가 잘못되어 공고가 거의 남지 않은 경우."""
    shown_count = len(site.notices)
    if shown_count < criteria.minimum_shown_count:
        yield (
            f"표시할 공고가 {shown_count:,}건으로 "
            f"기준 {criteria.minimum_shown_count:,}건보다 적습니다."
        )


def find_sudden_decrease(site: SiteOutput, criteria: CheckCriteria) -> Iterator[str]:
    """공고가 갑자기 줄어든 경우. 수집 기간을 바꾼 직후에는 비교하지 않는다."""
    previous = criteria.previous_meta
    if previous is None or _window_length(previous) != _window_length(site.meta):
        return
    previous_count, shown_count = previous["shownCount"], len(site.notices)
    if shown_count <= previous_count * (1 - MAX_DECREASE_RATIO):
        yield (
            f"표시할 공고가 직전 빌드 {previous_count:,}건에서 "
            f"{shown_count:,}건으로 줄었습니다. 실제로 줄어든 것이면 "
            "Actions 캐시를 지우고 다시 실행하세요."
        )


def find_foreign_coordinates(site: SiteOutput, _: CheckCriteria) -> Iterator[str]:
    """위치를 잘못 찾아 한국 밖에 표시되는 공고."""
    outside_ids = [
        notice["id"]
        for notice in site.notices + site.closed
        if not _is_in_korea(notice["lng"], notice["lat"])
    ]
    if outside_ids:
        yield f"좌표가 한국 밖인 공고: {_summarize(outside_ids)}"


def find_missing_photos(site: SiteOutput, _: CheckCriteria) -> Iterator[str]:
    """화면이 요청하지만 출력 폴더에 없는 사진."""
    missing_paths = [
        path
        for notice in site.notices
        for path in _photo_paths(notice)
        if not (site.directory / path).is_file()
    ]
    if missing_paths:
        yield f"참조한 사진 파일이 없음: {_summarize(missing_paths)}"


def find_personal_data(site: SiteOutput, _: CheckCriteria) -> Iterator[str]:
    """자동 검수가 놓친 개인정보."""
    for label, pattern in PERSONAL_DATA.items():
        exposed_ids = [
            notice["id"]
            for notice in site.notices
            if any(pattern.search(notice[name]) for name in PUBLIC_TEXT_FIELDS)
        ]
        if exposed_ids:
            yield (
                f"{label}로 보이는 표기가 있는 공고: {_summarize(exposed_ids)}. "
                "hidden_notices.txt 에 적으면 빼고 배포합니다."
            )


def find_api_key(site: SiteOutput, criteria: CheckCriteria) -> Iterator[str]:
    """인증키의 원문이나 URL 인코딩 형태가 들어간 파일."""
    if not criteria.api_key:
        return
    raw_key = unquote(criteria.api_key)
    forbidden_values = {raw_key.encode(), quote(raw_key, safe="").encode()}
    leaked_paths = [
        path.relative_to(site.directory).as_posix()
        for path in site.files()
        if _contains_any(path.read_bytes(), forbidden_values)
    ]
    if leaked_paths:
        yield f"인증키가 들어 있는 파일: {_summarize(leaked_paths)}"


def find_outdated_collection(
    site: SiteOutput, criteria: CheckCriteria
) -> Iterator[str]:
    """새로 수집하지 못하고 오래된 자료로 만든 빌드."""
    collected_text = site.build["collectedAt"]
    collected_at = datetime.strptime(collected_text, COLLECTED_AT_FORMAT).replace(
        tzinfo=KST
    )
    if criteria.checked_at - collected_at > MAX_COLLECTION_AGE:
        hours = MAX_COLLECTION_AGE // timedelta(hours=1)
        yield f"수집 시각 {collected_text} 이 {hours}시간보다 오래됐습니다."


def find_oversize(site: SiteOutput, _: CheckCriteria) -> Iterator[str]:
    """GitHub Pages 에 올릴 수 없는 크기."""
    size_mb = sum(path.stat().st_size for path in site.files()) / BYTES_PER_MB
    if size_mb > MAX_SITE_MB:
        yield f"전체 크기 {size_mb:,.0f}MB 가 상한 {MAX_SITE_MB}MB 를 넘었습니다."


CHECKS = (
    find_low_count,
    find_sudden_decrease,
    find_foreign_coordinates,
    find_missing_photos,
    find_personal_data,
    find_api_key,
    find_outdated_collection,
    find_oversize,
)


def _window_length(meta: dict) -> timedelta:
    return date.fromisoformat(meta["lastDay"]) - date.fromisoformat(meta["firstDay"])


def _is_in_korea(lng: float, lat: float) -> bool:
    west, east = KOREA_LNG_RANGE
    south, north = KOREA_LAT_RANGE
    return west <= lng <= east and south <= lat <= north


def _photo_paths(notice: dict) -> list[str]:
    if not notice["photos"]:
        return []
    cards = [
        f"photo/{notice['id']}-{number}.webp"
        for number in range(1, len(notice["photos"]) + 1)
    ]
    return [f"face/{notice['id']}.webp", *cards]


def _contains_any(content: bytes, values: set[bytes]) -> bool:
    return any(value in content for value in values)


def _summarize(items: Sequence[str]) -> str:
    """'3건 (가, 나, 다)'. 많으면 앞의 몇 개만 적는다."""
    examples = ", ".join(items[:MAX_EXAMPLES])
    omitted = " 등" if len(items) > MAX_EXAMPLES else ""
    return f"{len(items):,}건 ({examples}{omitted})"
