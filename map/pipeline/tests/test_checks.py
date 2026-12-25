"""배포 전 점검이 문제를 빠짐없이 찾는지 확인한다. 번호와 주소는 모두 지어낸 것이다."""

import json
import os
from datetime import datetime, timedelta
from pathlib import Path

import pytest

from pipeline.checks import (
    BYTES_PER_MB,
    MAX_SITE_MB,
    CheckCriteria,
    SiteCheckError,
    verify_site,
)
from pipeline.public_api import KST

COLLECTED_AT = datetime(2026, 12, 25, 8, 36, tzinfo=KST)
META = {"firstDay": "20261125", "lastDay": "20261225"}
API_KEY = "sample+key/with==symbols"
ENCODED_API_KEY = "sample%2Bkey%2Fwith%3D%3Dsymbols"


class FakeSite:
    """점검을 통과하는 가짜 출력 폴더. 항목을 바꾼 뒤 write 로 저장한다."""

    def __init__(self, directory: Path) -> None:
        self.directory = directory
        self.build = {"dataPath": "day/1", "collectedAt": "2026-12-25 08:36"}
        self.notice = {
            "id": "1",
            "lng": 127.0,
            "lat": 37.5,
            "photos": [[720, 540], [640, 480]],
            "remark": "온순함",
            "foundPlace": "예시로 12-3 인근",
        }
        self.closed = {"id": "2", "lng": 126.5, "lat": 33.5}
        for name in ("face/1.webp", "photo/1-1.webp", "photo/1-2.webp"):
            self.write_file(name, b"photo")

    def write_file(self, name: str, content: bytes) -> Path:
        path = self.directory / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
        return path

    def write_json(self, name: str, document: dict) -> None:
        self.write_file(name, json.dumps(document, ensure_ascii=False).encode())

    def write(self) -> None:
        self.write_json("build.json", self.build)
        self.write_json("day/1/core.json", {"meta": META, "notices": [self.notice]})
        self.write_json("day/1/more.json", {"closed": [self.closed]})


def make_criteria(**changes) -> CheckCriteria:
    defaults = {"minimum_shown_count": 1, "checked_at": COLLECTED_AT}
    return CheckCriteria(**{**defaults, **changes})


@pytest.fixture
def site(tmp_path: Path) -> FakeSite:
    return FakeSite(tmp_path)


def find_problems(site: FakeSite, criteria: CheckCriteria) -> list[str]:
    site.write()
    with pytest.raises(SiteCheckError) as caught:
        verify_site(site.directory, criteria)
    return caught.value.problems


def test_normal_site_passes(site):
    site.write()
    criteria = make_criteria(api_key=API_KEY, previous_meta={**META, "shownCount": 1})
    verify_site(site.directory, criteria)


def test_too_few_notices_are_rejected_by_default(site):
    criteria = CheckCriteria(checked_at=COLLECTED_AT)
    [problem] = find_problems(site, criteria)
    assert "1건으로 기준 500건보다 적습니다" in problem


def test_sudden_decrease_is_rejected(site):
    previous_meta = {**META, "shownCount": 2}
    [problem] = find_problems(site, make_criteria(previous_meta=previous_meta))
    assert problem.startswith("표시할 공고가 직전 빌드 2건에서 1건으로 줄었습니다.")


def test_decrease_is_expected_after_the_window_is_shortened(site):
    """WINDOW_DAYS 를 60에서 30으로 줄인 상황."""
    previous_meta = {
        "firstDay": "20261026",
        "lastDay": "20261225",
        "shownCount": 2,
    }
    site.write()
    verify_site(site.directory, make_criteria(previous_meta=previous_meta))


@pytest.mark.parametrize("group", ["notice", "closed"])
def test_coordinates_outside_korea_are_rejected(site, group):
    getattr(site, group).update(lng=37.5, lat=127.0)
    [problem] = find_problems(site, make_criteria())
    assert problem.startswith("좌표가 한국 밖인 공고: 1건")


@pytest.mark.parametrize("name", ["face/1.webp", "photo/1-2.webp"])
def test_missing_photo_is_rejected(site, name):
    (site.directory / name).unlink()
    [problem] = find_problems(site, make_criteria())
    assert problem == f"참조한 사진 파일이 없음: 1건 ({name})"


def test_notice_without_photos_needs_no_files(site):
    (site.directory / "face/1.webp").unlink()
    site.notice["photos"] = []
    site.write()
    verify_site(site.directory, make_criteria())


@pytest.mark.parametrize(
    ("label", "text"),
    [
        ("전화번호", "000-0000-0000"),
        ("전화번호", "연락 00000000000 바람"),
        ("전화번호", "00) 000-0000"),
        ("전화번호", "0000-0000-0000"),
        ("전화번호", "000/0000/0000"),
        ("전화번호", "연락처-000-0000-0000-"),
        ("주민등록번호", "000000-1000000"),
        ("이메일", "sample@example.com"),
    ],
)
def test_personal_data_is_rejected_without_repeating_it(site, label, text):
    site.notice["remark"] = f"문의 {text}"
    [problem] = find_problems(site, make_criteria())
    assert problem.startswith(f"{label}로 보이는 표기가 있는 공고: 1건 (1).")
    assert text not in problem


def test_found_place_is_also_checked_for_personal_data(site):
    site.notice["foundPlace"] = "예시로 12 (000-0000-0000)"
    [problem] = find_problems(site, make_criteria())
    assert problem.startswith("전화번호")


@pytest.mark.parametrize(
    "text",
    [
        "관리번호 26-1234, 공고 56호",
        "어미 2026-00391, 새끼 2026-00392, 2026-00393",
        "칩번호 000000000000000",
        "2026.12.24 구조",
        "예시로 101번길 12-34",
        "101동 앞",
    ],
)
def test_ordinary_numbers_are_accepted(site, text):
    site.notice["remark"] = text
    site.write()
    verify_site(site.directory, make_criteria())


@pytest.mark.parametrize("written", [API_KEY, ENCODED_API_KEY])
@pytest.mark.parametrize("registered", [API_KEY, ENCODED_API_KEY])
def test_api_key_is_found_in_any_file_and_form(site, registered, written):
    site.write_file("day/0/core.json", f"?serviceKey={written}&".encode())
    [problem] = find_problems(site, make_criteria(api_key=registered))
    assert problem == "인증키가 들어 있는 파일: 1건 (day/0/core.json)"


def test_outdated_collection_is_rejected(site):
    late = COLLECTED_AT + timedelta(hours=3, minutes=1)
    [problem] = find_problems(site, make_criteria(checked_at=late))
    assert "2026-12-25 08:36" in problem


def test_oversized_site_is_rejected(site):
    large_file = site.write_file("static-1/large.bin", b"")
    os.truncate(large_file, (MAX_SITE_MB + 1) * BYTES_PER_MB)
    [problem] = find_problems(site, make_criteria())
    assert "951MB" in problem


def test_all_problems_are_reported_at_once(site):
    site.notice.update(lng=0.0, remark="000-0000-0000", photos=[[720, 540]] * 3)
    site.build["collectedAt"] = "2026-12-24 08:36"
    criteria = make_criteria(
        minimum_shown_count=500, previous_meta={**META, "shownCount": 3_900}
    )
    problems = find_problems(site, criteria)
    assert len(problems) == 6
    message = str(SiteCheckError(problems))
    assert "문제 6건" in message
    assert all(problem in message for problem in problems)


def test_long_lists_are_shortened(site):
    site.notice["photos"] = [[720, 540]] * 9
    [problem] = find_problems(site, make_criteria())
    assert problem.startswith("참조한 사진 파일이 없음: 7건 (photo/1-3.webp, ")
    assert problem.endswith("photo/1-7.webp 등)")
