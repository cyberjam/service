"""사이트 폴더의 구조와 이전 빌드 보관을 확인한다. 화면 파일은 가짜를 쓴다."""

import json
from datetime import datetime
from pathlib import Path

import pytest

from pipeline.public_api import KST
from pipeline.settings import Settings
from pipeline.site_builder import (
    KEPT_BUILDS,
    PRELOAD_MARK,
    SITE_DIR,
    BuildCache,
    BuildInfo,
    SiteBuilder,
    read_json,
    rewrite_index_page,
)

INDEX_PAGE = f"""<!doctype html>
<link rel="canonical" href="{Settings.site_url}">
<meta property="og:image" content="{Settings.site_url}og.png">
<link rel="stylesheet" href="static/css/style.css">
{PRELOAD_MARK}
<script type="module" src="./static/js/main.js"></script>
"""
MORE = {"closed": [], "officialShelters": []}


class FakePhotos:
    """사진 보관소 대신 파일 하나를 더한다."""

    def export(self, output_dir: Path) -> None:
        (output_dir / "face").mkdir()
        (output_dir / "face" / "1.webp").write_bytes(b"face")


class BrokenPhotos:
    """사진을 옮기다가 실패한 상황."""

    def export(self, output_dir: Path) -> None:
        raise OSError("디스크 오류")


class Workshop:
    """임시 폴더에서 빌드와 보관을 되풀이한다."""

    def __init__(self, directory: Path) -> None:
        self.site_dir = directory / "site"
        self.settings = Settings(
            api_key="",
            output_dir=directory / "dist",
            goatcounter_code="sample-code",
            contact_url="https://example.com/issues",
            site_url="https://example.com/service/",
        )
        self.cache = BuildCache(directory / "builds")
        self.write_site_file("index.html", INDEX_PAGE)
        self.write_site_file("robots.txt", "User-agent: *")
        self.write_site_file("static/js/main.js", "// 첫 버전")

    @property
    def output_dir(self) -> Path:
        return self.settings.output_dir

    def write_site_file(self, path: str, content: str) -> None:
        file_path = self.site_dir / path
        file_path.parent.mkdir(parents=True, exist_ok=True)
        file_path.write_text(content, encoding="utf-8")

    def build(self, build_id: str = "20261225-0836", shown_count: int = 2) -> dict:
        """빌드하고 build.json 의 내용을 돌려준다."""
        core = {
            "meta": {"shownCount": shown_count},
            "shelters": [],
            "notices": [{"id": str(number)} for number in range(shown_count)],
        }
        builder = SiteBuilder(self.settings, [FakePhotos(), self.cache], self.site_dir)
        builder.build(core, MORE, BuildInfo(build_id, "2026-12-25 08:36"))
        return json.loads((self.output_dir / "build.json").read_text())

    def build_and_save(self, build_id: str) -> dict:
        build = self.build(build_id)
        self.cache.save(self.output_dir)
        return build

    def output_names(self, pattern: str) -> list[str]:
        return sorted(path.name for path in self.output_dir.glob(pattern))


@pytest.fixture
def workshop(tmp_path: Path) -> Workshop:
    return Workshop(tmp_path)


def test_build_info_is_named_after_the_collection_time():
    collected_at = datetime(2026, 12, 25, 8, 36, tzinfo=KST)
    assert BuildInfo.from_time(collected_at) == BuildInfo(
        build_id="20261225-0836", collected_at="2026-12-25 08:36"
    )


def test_output_has_the_documented_structure(workshop):
    build = workshop.build()
    files = {
        path.relative_to(workshop.output_dir).as_posix()
        for path in workshop.output_dir.rglob("*")
        if path.is_file()
    }
    assert files == {
        "index.html",
        "robots.txt",
        "build.json",
        "day/20261225-0836/core.json",
        "day/20261225-0836/more.json",
        f"{build['staticPath']}/js/main.js",
        "face/1.webp",
    }


def test_build_json_tells_the_page_where_to_read(workshop):
    build = workshop.build()
    static_path = build.pop("staticPath")
    assert (workshop.output_dir / static_path / "js" / "main.js").exists()
    assert build == {
        "buildId": "20261225-0836",
        "collectedAt": "2026-12-25 08:36",
        "dataPath": "day/20261225-0836",
        "goatcounterCode": "sample-code",
        "contactUrl": "https://example.com/issues",
    }


def test_index_page_is_rewritten(workshop):
    static_path = workshop.build()["staticPath"]
    html = (workshop.output_dir / "index.html").read_text(encoding="utf-8")
    assert f'href="{static_path}/css/style.css"' in html
    assert f'src="./{static_path}/js/main.js"' in html
    assert 'href="https://example.com/service/"' in html
    assert 'content="https://example.com/service/og.png"' in html


def test_index_page_lists_every_module_to_preload(workshop):
    workshop.write_site_file("static/js/ui/panel.js", "// 화면 코드")
    static_path = workshop.build()["staticPath"]
    html = (workshop.output_dir / "index.html").read_text(encoding="utf-8")
    links = [line.strip() for line in html.splitlines() if "modulepreload" in line]
    assert links == [
        f'<link rel="modulepreload" href="{static_path}/js/main.js" />',
        f'<link rel="modulepreload" href="{static_path}/js/ui/panel.js" />',
    ]
    assert PRELOAD_MARK not in html


def test_real_index_page_has_a_place_for_the_preload_list():
    assert PRELOAD_MARK in (SITE_DIR / "index.html").read_text(encoding="utf-8")


@pytest.mark.parametrize("site_url", ["https://a.example/b/", "https://a.example/b"])
def test_site_url_works_with_or_without_the_last_slash(site_url):
    html = f'<meta property="og:image" content="{Settings.site_url}og.png">'
    rewritten = rewrite_index_page(html, "static-1", site_url)
    assert rewritten == (
        '<meta property="og:image" content="https://a.example/b/og.png">'
    )


def test_unrelated_words_are_not_rewritten():
    html = '<a href="ecstatic/page">non-static/page</a>'
    assert rewrite_index_page(html, "static-1", "https://a.example") == html


def test_static_name_changes_only_with_its_content(workshop):
    first = workshop.build()["staticPath"]
    workshop.write_site_file("static/.DS_Store", "운영체제가 만든 파일")
    assert workshop.build()["staticPath"] == first
    assert not (workshop.output_dir / first / ".DS_Store").exists()
    workshop.write_site_file("static/js/main.js", "// 둘째 버전")
    assert workshop.build()["staticPath"] != first


def test_each_notice_takes_one_line(workshop):
    workshop.build(shown_count=3)
    text = (workshop.output_dir / "day/20261225-0836/core.json").read_text()
    notice_lines = [line for line in text.splitlines() if line.startswith('{"id"')]
    assert len(notice_lines) == 3
    assert len(json.loads(text)["notices"]) == 3


def test_recent_builds_are_kept(workshop):
    build_ids = [f"2026122{day}-0836" for day in range(1, KEPT_BUILDS + 3)]
    for build_id in build_ids:
        workshop.build_and_save(build_id)
    assert workshop.output_names("day/*") == build_ids[-KEPT_BUILDS:]


def test_previous_static_version_is_kept_until_the_next_change(workshop):
    first = workshop.build_and_save("20261221-0836")["staticPath"]
    workshop.write_site_file("static/js/main.js", "// 둘째 버전")
    second = workshop.build_and_save("20261222-0836")["staticPath"]
    assert workshop.output_names("static-*") == sorted([first, second])

    workshop.build_and_save("20261223-0836")
    assert workshop.output_names("static-*") == sorted([first, second])

    workshop.write_site_file("static/js/main.js", "// 셋째 버전")
    third = workshop.build_and_save("20261224-0836")["staticPath"]
    assert workshop.output_names("static-*") == sorted([second, third])


def test_forgotten_notices_disappear_from_previous_builds(workshop):
    workshop.build("20261224-0836", shown_count=3)
    workshop.cache.save(workshop.output_dir)
    workshop.cache.forget({"1"})
    workshop.build("20261225-0836", shown_count=1)
    core = read_json(workshop.output_dir / "day/20261224-0836/core.json")
    assert [notice["id"] for notice in core["notices"]] == ["0", "2"]
    assert core["meta"] == {"shownCount": 3}


def test_failed_build_leaves_the_previous_output(workshop):
    workshop.build("20261224-0836")
    builder = SiteBuilder(workshop.settings, [BrokenPhotos()], workshop.site_dir)
    with pytest.raises(OSError, match="디스크 오류"):
        builder.build({}, MORE, BuildInfo("20261225-0836", "2026-12-25 08:36"))
    assert workshop.output_names("day/*") == ["20261224-0836"]
    leftovers = {path.name for path in workshop.output_dir.parent.iterdir()}
    assert leftovers == {"site", "dist"}


def test_previous_meta_comes_from_the_last_saved_build(workshop):
    assert workshop.cache.previous_meta() is None
    workshop.build("20261224-0836", shown_count=7)
    workshop.cache.save(workshop.output_dir)
    workshop.build("20261225-0836", shown_count=1)
    assert workshop.cache.previous_meta() == {"shownCount": 7}
