"""공고를 수집해 사이트를 만드는 전체 과정을 한 번 실행한다.

실행: cd map && python -m pipeline.run
"""

import logging
import os
import sys
import time
from collections.abc import Callable, Mapping
from pathlib import Path

from PIL import Image

from .checks import CheckCriteria, SiteCheckError, verify_site
from .faces import find_human_faces
from .geocode import geocode
from .hidden_notices import (
    HIDDEN_NOTICES_PATH,
    exclude_notices,
    find_requested_ids,
    read_requests,
)
from .notices import NoticeCatalog, NoticeCounts
from .photos import PhotoCache, PhotoReport
from .public_api import PublicDataClient, PublicDataError, Snapshot
from .rules import judge_all
from .screening.result import Screening
from .settings import MissingApiKeyError, Settings
from .site_builder import BuildCache, BuildInfo, SiteBuilder

SUMMARY_VARIABLE = "GITHUB_STEP_SUMMARY"
BLANK_PHOTO_SIZE = (64, 64)
EXPECTED_ERRORS = (MissingApiKeyError, PublicDataError, SiteCheckError)


class StepTimer:
    """단계를 실행하고 소요 시간을 잰다."""

    def __init__(self) -> None:
        self.seconds: dict[str, float] = {}

    def run[Result](
        self, step: str, action: Callable[..., Result], *arguments: object
    ) -> Result:
        """action 의 결과를 그대로 돌려준다. 실패한 단계의 시간도 남긴다."""
        print(f"[{step}] 시작", flush=True)
        started_at = time.monotonic()
        try:
            return action(*arguments)
        finally:
            self.seconds[step] = time.monotonic() - started_at


def main() -> None:
    """수집부터 점검까지 실행하고 결과를 표로 남긴다."""
    settings = Settings.from_env()
    ensure_faces_can_be_hidden()
    photo_cache = PhotoCache(settings.cache_dir / "photos")
    build_cache = BuildCache(settings.cache_dir / "builds")
    timer = StepTimer()

    collected = timer.run("수집", collect, settings)
    hidden_ids = find_requested_ids(collected.rows, read_requests(HIDDEN_NOTICES_PATH))
    for cache in (photo_cache, build_cache):
        cache.forget(hidden_ids)
    snapshot = exclude_notices(collected, hidden_ids)
    catalog = classify(snapshot, timer)
    photo_report = timer.run(
        "사진", photo_cache.sync, catalog.shown_rows, settings.photo_budget_seconds
    )
    core, more = catalog.to_core(photo_cache.sizes), catalog.to_more()
    build_info = BuildInfo.from_time(snapshot.collected_at)
    builder = SiteBuilder(settings, [photo_cache, build_cache])
    timer.run("빌드", builder.build, core, more, build_info)
    try:
        timer.run("점검", check_and_keep, settings, build_cache)
    finally:
        counts = describe_counts(catalog.counts, photo_report, len(hidden_ids))
        publish_summary(format_summary(counts, timer.seconds))


def ensure_faces_can_be_hidden() -> None:
    """얼굴 검출 모델을 불러올 수 없으면 예외를 내고 멈춘다.

    blur_people 은 실패해도 원본 사진을 돌려주므로, 미리 확인하지 않으면
    사람 얼굴이 그대로 공개된다.
    """
    find_human_faces(Image.new("RGB", BLANK_PHOTO_SIZE))


def collect(settings: Settings) -> Snapshot:
    """공공데이터 API에서 공고와 보호소를 받는다."""
    return PublicDataClient(settings.api_key).fetch_snapshot(settings.window_days)


def classify(snapshot: Snapshot, timer: StepTimer) -> NoticeCatalog:
    """공고를 검수하고 위치를 찾아 표시, 제외, 보호 종료로 나눈다."""
    screenings = timer.run("검수", judge_all, snapshot.rows)
    public_rows = replace_places(snapshot.rows, screenings)
    locations = timer.run("지오코딩", geocode, public_rows)
    return NoticeCatalog(snapshot, screenings, locations)


def replace_places(rows: list[dict], screenings: Mapping[str, Screening]) -> list[dict]:
    """검수가 지운 번지와 동·호수가 핀의 위치와 이름으로 드러나지 않게 한다."""
    return [
        {**row, "happenPlace": screenings[row["desertionNo"]].found_place}
        for row in rows
    ]


def check_and_keep(settings: Settings, build_cache: BuildCache) -> None:
    """점검을 통과한 빌드만 보관한다. 실패한 빌드는 다음 점검의 기준이 될 수 없다."""
    criteria = CheckCriteria(
        api_key=settings.api_key, previous_meta=build_cache.previous_meta()
    )
    verify_site(settings.output_dir, criteria)
    build_cache.save(settings.output_dir)


def describe_counts(
    notices: NoticeCounts, photos: PhotoReport, hidden_count: int
) -> dict[str, int]:
    """실행 요약에 적을 건수."""
    return {
        "수집": notices.total + hidden_count,
        "요청에 따른 숨김": hidden_count,
        "보호 중": notices.protected,
        "검수 제외": notices.excluded,
        "위치 불명(종료 포함)": notices.unlocated,
        "표시": notices.shown,
        "보호 종료": notices.closed,
        "사진을 처리한 공고": photos.processed_notices,
        "사진을 다음 실행으로 이월한 공고": photos.postponed_notices,
        "받지 못한 사진": photos.failed_photos,
        "가린 얼굴": photos.blurred_faces,
    }


def format_summary(counts: Mapping[str, int], seconds: Mapping[str, float]) -> str:
    """건수와 단계별 소요 시간을 마크다운 표로 만든다."""
    count_rows = [f"| {name} | {count:,} |" for name, count in counts.items()]
    time_rows = [f"| {step} | {spent:,.1f}초 |" for step, spent in seconds.items()]
    return "\n".join(
        [
            "| 항목 | 건수 |",
            "|---|---:|",
            *count_rows,
            "",
            "| 단계 | 소요 시간 |",
            "|---|---:|",
            *time_rows,
        ]
    )


def publish_summary(summary: str, environ: Mapping[str, str] = os.environ) -> None:
    """표준출력과, GitHub Actions 에서는 실행 요약에도 남긴다."""
    print(summary)
    summary_path = environ.get(SUMMARY_VARIABLE)
    if summary_path:
        with Path(summary_path).open("a", encoding="utf-8") as summary_file:
            summary_file.write(f"{summary}\n")


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    try:
        main()
    except EXPECTED_ERRORS as error:
        publish_summary(str(error))
        sys.exit(1)
