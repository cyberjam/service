"""사이트 폴더의 구조를 확인한다. 화면 파일은 가짜를 쓴다."""

import json
from datetime import datetime
from pathlib import Path

import pytest
from PIL import Image

from pipeline.public_api import KST
from pipeline.settings import Settings
from pipeline.site_builder import (
    PRELOAD_MARK,
    SITE_DIR,
    BuildInfo,
    SiteBuilder,
    rewrite_index_page,
)


class BrokenPhotos:
    """사진을 옮기다가 실패한 상황."""

    def export(self, output_dir: Path) -> None:
        raise OSError("디스크 오류")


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
        "day/20261225-0836/build.json",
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


def test_home_screen_icons_have_the_declared_sizes():
    manifest = json.loads(
        (SITE_DIR / "manifest.webmanifest").read_text(encoding="utf-8")
    )
    for icon in manifest["icons"]:
        with Image.open(SITE_DIR / icon["src"]) as image:
            assert f"{image.width}x{image.height}" == icon["sizes"]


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
    workshop.build(notices=[{"id": "0"}, {"id": "1"}, {"id": "2"}])
    text = (workshop.output_dir / "day/20261225-0836/core.json").read_text()
    notice_lines = [line for line in text.splitlines() if line.startswith('{"id"')]
    assert len(notice_lines) == 3
    assert len(json.loads(text)["notices"]) == 3


def test_failed_build_leaves_the_previous_output(workshop):
    workshop.build("20261224-0836")
    builder = SiteBuilder(workshop.settings, [BrokenPhotos()], workshop.site_dir)
    with pytest.raises(OSError, match="디스크 오류"):
        builder.build({}, {}, BuildInfo("20261225-0836", "2026-12-25 08:36"))
    assert workshop.output_names("day/*") == ["20261224-0836"]
    leftovers = {path.name for path in workshop.output_dir.parent.iterdir()}
    assert leftovers == {"site", "dist"}
