"""이전 빌드를 언제까지, 어떤 내용으로 보관하는지 확인한다."""

import json
import shutil
from collections.abc import Callable
from pathlib import Path

import pytest

from pipeline.site_builder import read_json

PREVIOUS_DAY = "20261225-0717"


def test_builds_of_the_last_day_are_kept(workshop):
    for build_id in ("20261224-0717", "20261224-0917", "20261224-2117"):
        workshop.build_and_save(build_id)

    workshop.build("20261225-0836")

    assert workshop.output_names("day/*") == [
        "20261224-0917",
        "20261224-2117",
        "20261225-0836",
    ]


def test_previous_build_is_kept_even_after_a_long_outage(workshop):
    """배포 직후에는 이전 build.json 을 받은 화면이 있다."""
    for build_id in ("20261220-0717", "20261220-0917"):
        workshop.build_and_save(build_id)

    workshop.build("20261225-0836")

    assert workshop.output_names("day/*") == ["20261220-0917", "20261225-0836"]


def test_static_is_kept_while_a_kept_build_uses_it(workshop):
    first = workshop.build_and_save("20261224-0717")["staticPath"]
    workshop.write_site_file("static/js/main.js", "// 둘째 버전")
    second = workshop.build_and_save("20261224-0917")["staticPath"]
    workshop.write_site_file("static/js/main.js", "// 셋째 버전")
    third = workshop.build_and_save("20261224-1117")["staticPath"]
    assert workshop.output_names("static-*") == sorted([first, second, third])

    workshop.build("20261225-0836")
    assert workshop.output_names("static-*") == sorted([second, third])


def test_previous_builds_keep_only_the_current_texts(workshop):
    """검수 규칙을 고치거나 숨김 요청을 받으면 이전 자료에서도 문구가 사라진다."""
    unchanged = {"id": "1", "foundPlace": "예시로", "remark": "온순함"}
    exposed = {"id": "2", "foundPlace": "예시로 12", "remark": "온순함"}
    hidden = {"id": "3", "foundPlace": "예시로", "remark": "온순함"}
    workshop.build_and_save(PREVIOUS_DAY, [unchanged, exposed, hidden])

    workshop.build("20261225-0836", [unchanged, {**exposed, "foundPlace": "예시로"}])

    previous_core = read_json(workshop.output_dir / f"day/{PREVIOUS_DAY}/core.json")
    assert previous_core["notices"] == [unchanged]
    assert previous_core["shelters"] == [{"name": "예시보호소"}]
    assert previous_core["meta"]["shownCount"] == 3


def test_previous_meta_comes_from_the_last_saved_build(workshop):
    assert workshop.cache.previous_meta() is None
    workshop.build_and_save(PREVIOUS_DAY)
    workshop.build("20261225-0836", [{"id": "1"}])
    assert workshop.cache.previous_meta() == {
        "shownCount": 2,
        "firstDay": "20261125",
        "lastDay": "20261225",
    }


def cut_off(path: Path) -> None:
    path.write_text(path.read_text(encoding="utf-8")[:20], encoding="utf-8")


def rename_count(path: Path) -> None:
    core = read_json(path)
    core["meta"]["count"] = core["meta"].pop("shownCount")
    path.write_text(json.dumps(core), encoding="utf-8")


@pytest.mark.parametrize(
    ("damaged_path", "damage"),
    [
        (f"day/{PREVIOUS_DAY}/core.json", cut_off),
        (f"day/{PREVIOUS_DAY}/core.json", rename_count),
        (f"day/{PREVIOUS_DAY}/build.json", Path.unlink),
        ("static-*", shutil.rmtree),
    ],
    ids=["cut off", "old format", "missing file", "missing static"],
)
def test_unreadable_build_is_dropped(
    workshop, caplog, damaged_path: str, damage: Callable[[Path], None]
):
    """자료 형식을 바꾼 뒤에도 보관한 빌드 때문에 갱신이 멈추지 않아야 한다."""
    workshop.build_and_save(PREVIOUS_DAY)
    [path] = workshop.cache_dir.glob(damaged_path)
    damage(path)

    assert workshop.cache.previous_meta() is None
    workshop.build("20261225-0836")
    assert workshop.output_names("day/*") == ["20261225-0836"]
    assert f"보관한 빌드 {PREVIOUS_DAY} 을 버립니다" in caplog.text
