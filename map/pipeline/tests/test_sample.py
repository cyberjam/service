"""예시 사이트가 인증키와 네트워크 없이, 모든 특징을 담아 만들어지는지 확인한다."""

import json
import socket
from collections import Counter
from datetime import datetime
from pathlib import Path

import pytest
from PIL import Image

from pipeline.notices import OUTCOMES
from pipeline.public_api import KST
from pipeline.sample import SampleFactory, build_sample_site, read_sample_settings

COLLECTED_AT = datetime(2026, 12, 25, 8, 36, tzinfo=KST)
TODAY = "20261225"
TWO_DAYS_LATER = "20261227"
VAGUE_ERROR_KM = 2.5

FEATURES = {
    "사진 2장 이상": lambda notice: len(notice["photos"]) >= 2,
    "사진 없음": lambda notice: not notice["photos"],
    "가림 사진": lambda notice: notice.get("hasGraphicPhoto"),
    "오늘 종료": lambda notice: notice["noticeEnd"] == TODAY,
    "종료 임박": lambda notice: TODAY < notice["noticeEnd"] <= TWO_DAYS_LATER,
    "공고 종료": lambda notice: notice["noticeEnd"] < TODAY,
    "입양 예정": lambda notice: notice.get("isAdoptionPending"),
    "위치 불명확": lambda notice: notice["errorKm"] > VAGUE_ERROR_KM,
    "인계 장소": lambda notice: notice.get("isHandedOver"),
    "특이사항 숨김": lambda notice: notice.get("isRemarkHidden"),
    "60일 미만": lambda notice: notice.get("isNewborn"),
}


def refuse_connection(*_arguments, **_options) -> None:
    raise AssertionError("예시 사이트는 네트워크를 쓰지 않아야 합니다.")


@pytest.fixture(scope="module")
def output_dir(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """예시 사이트를 한 번만 만들어 함께 쓴다."""
    directory = tmp_path_factory.mktemp("sample")
    static_dir = directory / "site" / "static"
    static_dir.mkdir(parents=True)
    (static_dir / "main.js").touch()
    (directory / "site" / "index.html").write_text('<script src="static/main.js">')
    settings = read_sample_settings({"OUTPUT_DIR": str(directory / "dist")})
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(socket, "socket", refuse_connection)
        build_sample_site(settings, directory / "site", COLLECTED_AT)
    return settings.output_dir


@pytest.fixture(scope="module")
def core(output_dir: Path) -> dict:
    return json.loads((output_dir / "day/20261225-0836/core.json").read_text("utf-8"))


@pytest.fixture(scope="module")
def more(output_dir: Path) -> dict:
    return json.loads((output_dir / "day/20261225-0836/more.json").read_text("utf-8"))


@pytest.mark.parametrize("name", FEATURES)
def test_every_feature_has_an_example(core, name):
    assert any(FEATURES[name](notice) for notice in core["notices"])


def test_one_town_is_crowded_and_some_notices_overlap(core):
    towns = Counter(notice["placeLabel"] for notice in core["notices"])
    points = Counter((notice["lng"], notice["lat"]) for notice in core["notices"])
    assert towns.most_common(1)[0][1] >= 10
    assert points.most_common(1)[0][1] >= 2


def test_notices_are_scattered_nationwide(core):
    latitudes = [notice["lat"] for notice in core["notices"]]
    districts = {notice["district"] for notice in core["notices"]}
    assert len(core["notices"]) == 60
    assert len(districts) >= 15
    assert min(latitudes) < 34 and max(latitudes) > 37


def test_enough_notices_start_today_and_the_rest_are_spread_out(core):
    """화면은 10건 이상 등록된 최근 날짜를 소개하고, 최근 2주의 등록 과정을 재생한다."""
    starts = Counter(notice["noticeStart"] for notice in core["notices"])
    assert starts[TODAY] >= 10
    assert len(starts) >= 8


def test_closed_notices_cover_every_outcome(more):
    outcomes = {notice["outcome"] for notice in more["closed"]}
    assert outcomes == set(OUTCOMES.values())


def test_shelters_are_clearly_fictional(core, more):
    shelters = core["shelters"] + more["officialShelters"]
    assert all("예시 보호소" in shelter["name"] for shelter in shelters)
    assert {shelter["tel"] for shelter in shelters} == {"000-0000-0000"}


def test_photo_files_match_the_recorded_sizes(output_dir, core):
    photographed = next(notice for notice in core["notices"] if notice["photos"])
    with Image.open(output_dir / f"photo/{photographed['id']}-1.webp") as photo:
        assert list(photo.size) == photographed["photos"][0]
    with Image.open(output_dir / f"face/{photographed['id']}.webp") as face:
        assert face.size == (96, 96)


def test_same_day_always_gives_the_same_notices():
    first = SampleFactory(COLLECTED_AT).create_all()
    assert SampleFactory(COLLECTED_AT).create_all() == first


def test_real_key_and_visit_counter_are_not_used():
    settings = read_sample_settings(
        {
            "DATA_GO_KR_KEY": "registered-key",
            "GOATCOUNTER_CODE": "real-counter",
            "OUTPUT_DIR": "elsewhere",
        }
    )
    assert settings.output_dir == Path("elsewhere")
    assert settings.api_key != "registered-key"
    assert settings.goatcounter_code == ""
