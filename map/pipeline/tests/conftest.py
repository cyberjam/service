"""여러 테스트가 함께 쓰는 준비 코드."""

import json
from collections.abc import Sequence
from pathlib import Path

import pytest

from pipeline.build_cache import BuildCache
from pipeline.settings import Settings
from pipeline.site_builder import PRELOAD_MARK, BuildInfo, SiteBuilder

INDEX_PAGE = f"""<!doctype html>
<link rel="canonical" href="{Settings.site_url}">
<meta property="og:image" content="{Settings.site_url}og.png">
<link rel="stylesheet" href="static/css/style.css">
{PRELOAD_MARK}
<script type="module" src="./static/js/main.js"></script>
"""
MORE = {"closed": [], "officialShelters": []}
NOTICES = [{"id": "1"}, {"id": "2"}]


class FakePhotos:
    """사진 보관소 대신 파일 하나를 더한다."""

    def export(self, output_dir: Path) -> None:
        (output_dir / "face").mkdir()
        (output_dir / "face" / "1.webp").write_bytes(b"face")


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
        self.cache_dir = directory / "builds"
        self.cache = BuildCache(self.cache_dir)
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

    def build(
        self, build_id: str = "20261225-0836", notices: Sequence[dict] = NOTICES
    ) -> dict:
        """빌드하고 build.json 의 내용을 돌려준다."""
        core = {
            "meta": {
                "shownCount": len(notices),
                "firstDay": "20261125",
                "lastDay": "20261225",
            },
            "shelters": [{"name": "예시보호소"}],
            "notices": notices,
        }
        builder = SiteBuilder(self.settings, [FakePhotos(), self.cache], self.site_dir)
        builder.build(core, MORE, BuildInfo(build_id, "2026-12-25 08:36"))
        return json.loads((self.output_dir / "build.json").read_text())

    def build_and_save(self, build_id: str, notices: Sequence[dict] = NOTICES) -> dict:
        """빌드하고 다음 빌드가 볼 수 있게 보관한다."""
        build = self.build(build_id, notices)
        self.cache.save(self.output_dir)
        return build

    def output_names(self, pattern: str) -> list[str]:
        return sorted(path.name for path in self.output_dir.glob(pattern))


@pytest.fixture
def workshop(tmp_path: Path) -> Workshop:
    """가짜 화면 파일로 빌드하는 임시 작업장."""
    return Workshop(tmp_path)
