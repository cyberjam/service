"""전체 과정의 순서와 실행 기록을 확인한다. 외부 자료를 쓰는 단계는 가짜로 대신한다."""

import json
import subprocess
import sys
from collections.abc import Collection
from dataclasses import replace
from datetime import datetime, timedelta
from functools import partial
from pathlib import Path

import pytest

from pipeline import run
from pipeline.build_cache import BuildCache
from pipeline.checks import CheckCriteria, SiteCheckError
from pipeline.photos import PhotoReport
from pipeline.public_api import KST, Snapshot
from pipeline.sample import SampleFactory, SamplePhotos, create_snapshot
from pipeline.settings import MAP_DIRECTORY
from pipeline.site_builder import SiteBuilder

COLLECTED_AT = datetime.now(KST)
# 사진을 그리는 시간을 아끼려고 사진 없는 공고만 쓴다
SAMPLES = [
    replace(sample, photo_count=0)
    for sample in SampleFactory(COLLECTED_AT).create_all()
]
SHOWN_SAMPLE_COUNT = 60


class FakePhotoCache(SamplePhotos):
    """사진을 받는 대신 예시 사진을 쓴다."""

    def __init__(self, directory: Path) -> None:
        super().__init__(SAMPLES)

    def forget(self, notice_ids: Collection[str]) -> None:
        """예시 공고에는 지울 사진이 없다."""

    def sync(self, rows: list[dict], budget_seconds: float) -> PhotoReport:
        return PhotoReport(
            processed_notices=len(rows),
            postponed_notices=7,
            missing_photos=5,
            failed_photos=3,
            blurred_faces=2,
        )


class FakeClient:
    """실행할 때마다 collected 에 넣어 둔 공고를 돌려준다."""

    collected = SAMPLES
    collected_at = COLLECTED_AT

    def __init__(self, api_key: str) -> None:
        self.api_key = api_key

    def fetch_snapshot(self, window_days: int) -> Snapshot:
        return create_snapshot(self.collected, self.collected_at)


@pytest.fixture
def workspace(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """외부 자료 대신 가짜를 쓰도록 run 모듈을 바꾼 임시 폴더."""
    static_dir = tmp_path / "site" / "static"
    static_dir.mkdir(parents=True)
    (static_dir / "main.js").touch()
    (tmp_path / "site" / "index.html").write_text('<script src="static/main.js">')
    fakes = {
        "check_models": lambda: None,
        "PublicDataClient": FakeClient,
        "PhotoCache": FakePhotoCache,
        "judge_all": lambda rows: {sample.id: sample.screening for sample in SAMPLES},
        "geocode": lambda rows: {sample.id: sample.location for sample in SAMPLES},
        "SiteBuilder": partial(SiteBuilder, site_dir=tmp_path / "site"),
        "CheckCriteria": partial(CheckCriteria, minimum_shown_count=1),
        "HIDDEN_NOTICES_PATH": tmp_path / "hidden_notices.txt",
    }
    for name, fake in fakes.items():
        monkeypatch.setattr(run, name, fake)
    monkeypatch.setenv("DATA_GO_KR_KEY", "sample-key")
    monkeypatch.setenv("OUTPUT_DIR", str(tmp_path / "dist"))
    monkeypatch.setenv("CACHE_DIR", str(tmp_path / "cache"))
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(tmp_path / "summary.md"))
    return tmp_path


def read_core(workspace: Path) -> dict:
    build = json.loads((workspace / "dist" / "build.json").read_text("utf-8"))
    core_path = workspace / "dist" / build["dataPath"] / "core.json"
    return json.loads(core_path.read_text("utf-8"))


def test_main_builds_the_site_and_leaves_a_record(workspace, capsys):
    run.main()
    assert len(read_core(workspace)["notices"]) == SHOWN_SAMPLE_COUNT
    summary = (workspace / "summary.md").read_text("utf-8")
    assert summary in capsys.readouterr().out
    for line in ("| 표시 | 60 |", "| 검수 제외 | 2 |", "| 처리하지 못한 사진 | 3 |"):
        assert line in summary
    for step in ("수집", "검수", "지오코딩", "사진", "빌드", "점검"):
        assert f"| {step} |" in summary


def test_rejected_build_does_not_become_the_next_baseline(workspace, monkeypatch):
    run.main()
    monkeypatch.setattr(FakeClient, "collected", SAMPLES[: SHOWN_SAMPLE_COUNT // 2])
    for _ in range(2):
        with pytest.raises(SiteCheckError, match="60건에서 30건으로 줄었습니다"):
            run.main()
    build_cache = BuildCache(workspace / "cache" / "builds")
    assert build_cache.previous_meta()["shownCount"] == SHOWN_SAMPLE_COUNT
    summary = (workspace / "summary.md").read_text("utf-8")
    assert summary.count("| 표시 | 30 |") == 2


def test_checked_drop_is_published_and_becomes_the_baseline(workspace, monkeypatch):
    run.main()
    monkeypatch.setattr(FakeClient, "collected", SAMPLES[: SHOWN_SAMPLE_COUNT // 2])
    monkeypatch.setenv("ALLOW_NOTICE_DROP", "true")
    run.main()
    assert len(read_core(workspace)["notices"]) == SHOWN_SAMPLE_COUNT // 2
    monkeypatch.delenv("ALLOW_NOTICE_DROP")
    run.main()


def test_nothing_is_published_when_faces_cannot_be_hidden(workspace, monkeypatch):
    def fail_to_load() -> None:
        raise OSError("모델 파일 없음")

    monkeypatch.setattr(run, "check_models", fail_to_load)
    with pytest.raises(OSError, match="모델 파일 없음"):
        run.main()
    assert not (workspace / "dist").exists()


def test_geocoding_sees_only_the_screened_place(workspace, monkeypatch):
    geocoded_places = set()

    def remember_places(rows: list[dict]) -> dict:
        geocoded_places.update(row["happenPlace"] for row in rows)
        return {sample.id: sample.location for sample in SAMPLES}

    def hide_house_numbers(rows: list[dict]) -> dict:
        return {
            sample.id: replace(sample.screening, found_place="예시로")
            for sample in SAMPLES
        }

    monkeypatch.setattr(run, "geocode", remember_places)
    monkeypatch.setattr(run, "judge_all", hide_house_numbers)
    run.main()
    assert geocoded_places == {"예시로"}


def test_requested_notices_are_hidden(workspace):
    by_number, by_id = SAMPLES[0], SAMPLES[1]
    (workspace / "hidden_notices.txt").write_text(
        f"# 안내문\n{by_number.row['noticeNo']}\n\n{by_id.id}  # 메모\n",
        encoding="utf-8",
    )
    run.main()
    core = read_core(workspace)
    shown_ids = {notice["id"] for notice in core["notices"]}
    assert len(shown_ids) == SHOWN_SAMPLE_COUNT - 2
    assert shown_ids.isdisjoint({by_number.id, by_id.id})
    assert "| 요청에 따른 숨김 | 2 |" in (workspace / "summary.md").read_text("utf-8")


def test_requested_notice_disappears_from_previous_builds_too(workspace, monkeypatch):
    earlier = COLLECTED_AT - timedelta(hours=2)
    monkeypatch.setattr(FakeClient, "collected_at", earlier)
    run.main()
    hidden_id = SAMPLES[0].id
    (workspace / "hidden_notices.txt").write_text(hidden_id, encoding="utf-8")
    monkeypatch.setattr(FakeClient, "collected_at", COLLECTED_AT)
    run.main()
    data_files = list((workspace / "dist" / "day").rglob("*.json"))
    assert len(data_files) == 6
    assert all(hidden_id not in path.read_text("utf-8") for path in data_files)


def test_photos_of_a_notice_already_gone_are_deleted_on_request(workspace, monkeypatch):
    """보호소가 공식 공고를 먼저 내리면 수집한 목록에는 그 공고가 없다."""
    forgotten_ids = set()
    monkeypatch.setattr(
        FakePhotoCache, "forget", lambda self, ids: forgotten_ids.update(ids)
    )
    gone_id = "900000000000000"
    (workspace / "hidden_notices.txt").write_text(gone_id, encoding="utf-8")
    run.main()
    assert forgotten_ids == {gone_id}
    summary = (workspace / "summary.md").read_text("utf-8")
    assert f"| 수집 | {len(SAMPLES)} |" in summary
    assert "| 요청에 따른 숨김 | 1 |" in summary


def test_hidden_notices_are_not_reported_as_unlocated(workspace):
    """화면은 보호 중에서 제외와 표시를 뺀 나머지를 위치 불명으로 안내한다."""
    hidden_id = SAMPLES[0].id
    (workspace / "hidden_notices.txt").write_text(hidden_id, encoding="utf-8")
    run.main()
    meta = read_core(workspace)["meta"]
    assert meta["protectedCount"] - meta["excludedCount"] - meta["shownCount"] == 0


def test_missing_api_key_is_explained_in_the_summary(workspace, monkeypatch):
    monkeypatch.delenv("DATA_GO_KR_KEY")
    command = [sys.executable, "-m", "pipeline.run"]
    finished = subprocess.run(command, cwd=MAP_DIRECTORY, check=False)
    assert finished.returncode == 1
    assert "DATA_GO_KR_KEY" in (workspace / "summary.md").read_text("utf-8")


def test_summary_is_only_printed_outside_github_actions(capsys):
    run.publish_summary("표", environ={})
    assert capsys.readouterr().out == "표\n"
