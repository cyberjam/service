"""화면 파일, 공고 자료, 사진을 모아 배포할 사이트 폴더를 만든다."""

import hashlib
import json
import re
import shutil
import tempfile
from collections.abc import Collection, Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Protocol, Self

from .notices import COLLECTED_AT_FORMAT
from .settings import MAP_DIRECTORY, Settings

SITE_DIR = MAP_DIRECTORY / "site"
STATIC_DIR = "static"
STATIC_VERSIONS = "static-*"
INDEX_PAGE = "index.html"
DAY_DIR = "day"
BUILD_FILE = "build.json"
CORE_FILE = "core.json"
MORE_FILE = "more.json"
HIDDEN_FILES = ".*"

BUILD_ID_FORMAT = "%Y%m%d-%H%M"
STATIC_HASH_LENGTH = 8
KEPT_BUILDS = 5

STATIC_REFERENCE = re.compile(r"(?<![\w-])static/")
MODULE_FILES = "js/**/*.js"
# index.html 에서 미리 받을 모듈의 목록이 들어갈 자리
PRELOAD_MARK = (
    "<!-- 화면 코드 미리 받기 목록: 빌드할 때 채운다(pipeline/site_builder.py) -->"
)
# index.html 의 canonical, og:url, og:image 에 적혀 있는 주소
WRITTEN_SITE_URL = Settings.site_url


class OutputPart(Protocol):
    """출력 폴더에 자기 몫의 파일을 더하는 보관소. 사진과 이전 빌드가 해당한다."""

    def export(self, output_dir: Path) -> None:
        """만드는 중인 출력 폴더에 파일을 더한다."""


@dataclass(frozen=True)
class BuildInfo:
    """빌드 하나의 이름과 수집 시각."""

    build_id: str
    collected_at: str

    @classmethod
    def from_time(cls, collected_at: datetime) -> Self:
        """수집 시각으로 빌드 이름을 정한다."""
        return cls(
            build_id=collected_at.strftime(BUILD_ID_FORMAT),
            collected_at=collected_at.strftime(COLLECTED_AT_FORMAT),
        )


class SiteBuilder:
    """배포할 사이트 폴더를 만든다."""

    def __init__(
        self,
        settings: Settings,
        parts: Sequence[OutputPart],
        site_dir: Path = SITE_DIR,
    ) -> None:
        """site_dir 는 화면 파일(index.html, static/ 등)이 있는 폴더다."""
        self._settings = settings
        self._parts = parts
        self._site_dir = site_dir

    def build(self, core: dict, more: dict, build_info: BuildInfo) -> None:
        """출력 폴더를 새로 만들고, 모두 준비되면 한 번에 교체한다."""
        data_path = f"{DAY_DIR}/{build_info.build_id}"
        with _replace_when_ready(self._settings.output_dir) as new_dir:
            static_path = self._add_static(new_dir)
            self._add_pages(new_dir, static_path)
            write_json(new_dir / data_path / CORE_FILE, core)
            write_json(new_dir / data_path / MORE_FILE, more)
            build = {
                "buildId": build_info.build_id,
                "collectedAt": build_info.collected_at,
                "dataPath": data_path,
                "staticPath": static_path,
                "goatcounterCode": self._settings.goatcounter_code,
                "contactUrl": self._settings.contact_url,
            }
            write_json(new_dir / BUILD_FILE, build)
            for part in self._parts:
                part.export(new_dir)

    def _add_static(self, new_dir: Path) -> str:
        """static/ 을 내용 해시가 붙은 이름으로 복사하고 그 이름을 돌려준다."""
        copied_dir = new_dir / STATIC_DIR
        _copy_directory(self._site_dir / STATIC_DIR, copied_dir)
        static_path = f"{STATIC_DIR}-{hash_directory(copied_dir)}"
        copied_dir.rename(new_dir / static_path)
        return static_path

    def _add_pages(self, new_dir: Path, static_path: str) -> None:
        """site_dir 바로 아래의 파일을 복사하고 index.html 의 주소를 바꾼다."""
        for path in self._site_dir.iterdir():
            if path.is_file() and not path.match(HIDDEN_FILES):
                shutil.copy2(path, new_dir)
        index_path = new_dir / INDEX_PAGE
        html = add_module_preloads(
            index_path.read_text(encoding="utf-8"), self._site_dir / STATIC_DIR
        )
        page = rewrite_index_page(html, static_path, self._settings.site_url)
        index_path.write_text(page, encoding="utf-8")


class BuildCache:
    """이미 열려 있는 화면이 깨지지 않도록 이전 빌드의 자료와 static 을 보관한다."""

    def __init__(self, directory: Path) -> None:
        self._directory = directory

    def previous_meta(self) -> dict | None:
        """직전 빌드 core.json 의 meta. 보관한 빌드가 없으면 None."""
        last_build = self._read_last_build()
        if last_build is None:
            return None
        return read_json(self._directory / last_build["dataPath"] / CORE_FILE)["meta"]

    def export(self, output_dir: Path) -> None:
        """최근 빌드의 자료와 직전 static 버전을 출력 폴더에 더한다."""
        last_build = self._read_last_build()
        if last_build is None:
            return
        for path in [
            *self._recent_days(output_dir),
            *self._previous_statics(output_dir, last_build["staticPath"]),
        ]:
            _copy_directory(path, output_dir / path.relative_to(self._directory))

    def save(self, output_dir: Path) -> None:
        """출력 폴더의 빌드를 다음 실행을 위해 보관한다."""
        shutil.rmtree(self._directory, ignore_errors=True)
        for path in [output_dir / DAY_DIR, *output_dir.glob(STATIC_VERSIONS)]:
            _copy_directory(path, self._directory / path.name)
        shutil.copy2(output_dir / BUILD_FILE, self._directory)

    def forget(self, notice_ids: Collection[str]) -> None:
        """이전 빌드의 자료에서도 해당 공고를 지운다."""
        if not notice_ids:
            return
        for path in self._directory.glob(f"{DAY_DIR}/*/*.json"):
            write_json(path, without_notices(read_json(path), notice_ids))

    def _read_last_build(self) -> dict | None:
        path = self._directory / BUILD_FILE
        return read_json(path) if path.exists() else None

    def _recent_days(self, output_dir: Path) -> list[Path]:
        """이번 빌드와 합쳐 KEPT_BUILDS 개가 되도록 최근 것부터 고른다."""
        newest_first = sorted((self._directory / DAY_DIR).iterdir(), reverse=True)
        new_day_dir = output_dir / DAY_DIR
        others = [day for day in newest_first if not (new_day_dir / day.name).exists()]
        return others[: KEPT_BUILDS - 1]

    def _previous_statics(self, output_dir: Path, last_used: str) -> list[Path]:
        """static 이 바뀌었으면 직전 빌드의 것을, 그대로면 그 전에 쓰던 것을 고른다."""
        if not (output_dir / last_used).exists():
            return [self._directory / last_used]
        versions = self._directory.glob(STATIC_VERSIONS)
        return [version for version in versions if version.name != last_used]


def add_module_preloads(html: str, static_dir: Path) -> str:
    """화면 코드 전체를 미리 받게 한다.

    모듈은 다른 모듈을 부르는 단계마다 서버를 한 번 더 왕복해야 받을 수 있다.
    """
    names = [
        path.relative_to(static_dir).as_posix()
        for path in sorted(static_dir.glob(MODULE_FILES))
    ]
    links = [
        f'<link rel="modulepreload" href="{STATIC_DIR}/{name}" />' for name in names
    ]
    return html.replace(PRELOAD_MARK, "\n    ".join(links))


def rewrite_index_page(html: str, static_path: str, site_url: str) -> str:
    """static/ 참조를 이번 버전 폴더로, 적혀 있는 사이트 주소를 배포 주소로 바꾼다."""
    versioned = STATIC_REFERENCE.sub(f"{static_path}/", html)
    return versioned.replace(WRITTEN_SITE_URL, f"{site_url.rstrip('/')}/")


def without_notices(document: dict, notice_ids: Collection[str]) -> dict:
    """목록에서 해당 공고를 뺀 자료. 보호소처럼 id 가 없는 항목은 그대로 둔다."""
    return {
        name: [item for item in value if item.get("id") not in notice_ids]
        if isinstance(value, list)
        else value
        for name, value in document.items()
    }


def hash_directory(directory: Path) -> str:
    """파일 이름이나 내용이 하나라도 바뀌면 달라지는 값."""
    digest = hashlib.sha256()
    for path in sorted(directory.rglob("*")):
        if path.is_file():
            digest.update(path.relative_to(directory).as_posix().encode())
            digest.update(path.read_bytes())
    return digest.hexdigest()[:STATIC_HASH_LENGTH]


def read_json(path: Path) -> dict:
    """UTF-8 JSON 파일을 읽는다."""
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, document: dict) -> None:
    """배열의 항목을 한 줄에 하나씩 쓴다. 두 빌드의 차이를 줄 단위로 비교할 수 있다."""
    members = [f"{_to_json(key)}:{_to_lines(value)}" for key, value in document.items()]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("{" + ",\n".join(members) + "}\n", encoding="utf-8")


def _to_lines(value: object) -> str:
    if not isinstance(value, list):
        return _to_json(value)
    return "[\n" + ",\n".join(_to_json(item) for item in value) + "\n]"


def _to_json(value: object) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _copy_directory(source: Path, target: Path) -> None:
    shutil.copytree(source, target, ignore=shutil.ignore_patterns(HIDDEN_FILES))


@contextmanager
def _replace_when_ready(output_dir: Path) -> Iterator[Path]:
    """새 폴더를 채우는 데 성공했을 때만 출력 폴더와 교체한다."""
    output_dir.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(
        dir=output_dir.parent, prefix=f".{output_dir.name}-"
    ) as workspace:
        new_dir = Path(workspace, "new")
        new_dir.mkdir()
        yield new_dir
        if output_dir.exists():
            output_dir.rename(Path(workspace, "old"))
        new_dir.rename(output_dir)
