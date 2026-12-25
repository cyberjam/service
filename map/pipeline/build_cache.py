"""이미 열려 있는 화면이 깨지지 않도록 이전 빌드를 보관한다.

화면은 자신을 만든 빌드의 자료와 static 을 나중에도 요청한다.
"""

import logging
import shutil
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path
from typing import Self

from .site_builder import (
    BUILD_FILE,
    CORE_FILE,
    DAY_DIR,
    MORE_FILE,
    copy_directory,
    read_build_time,
    read_json,
    write_json,
)

KEPT_PERIOD = timedelta(hours=24)
STATIC_VERSIONS = "static-*"
# 다음 빌드의 공고 급감 점검이 비교하는 항목
COMPARED_META = ("shownCount", "firstDay", "lastDay")
# 공고 id 와, 검수 규칙을 고치면 달라질 수 있는 문구
SCREENED_FIELDS = ("id", "placeLabel", "foundPlace", "remark")

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class KeptBuild:
    """보관한 이전 빌드 하나."""

    built_at: datetime
    static_path: str
    meta: dict
    # day/ 아래의 경로별 내용
    documents: dict[str, dict]

    @classmethod
    def load(cls, day_dir: Path) -> Self:
        """형식이 다르거나 깨진 빌드는 KeyError, TypeError, ValueError, OSError 를 낸다."""
        documents = {
            name: read_json(day_dir / name)
            for name in (BUILD_FILE, CORE_FILE, MORE_FILE)
        }
        build, meta = documents[BUILD_FILE], documents[CORE_FILE]["meta"]
        return cls(
            built_at=read_build_time(day_dir.name),
            static_path=build["staticPath"],
            meta={name: meta[name] for name in COMPARED_META},
            documents={
                f"{DAY_DIR}/{day_dir.name}/{name}": document
                for name, document in documents.items()
            },
        )


class BuildCache:
    """이전 빌드의 자료와 static 을 보관하는 폴더."""

    def __init__(self, directory: Path) -> None:
        self._directory = directory

    def previous_meta(self) -> dict | None:
        """직전 빌드의 공고 수와 수집 기간. 읽을 수 있는 빌드가 없으면 None."""
        builds = self._read_builds()
        return builds[0].meta if builds else None

    def export(self, output_dir: Path) -> None:
        """최근 빌드의 자료와 그 빌드가 쓰던 static 을 출력 폴더에 더한다.

        이번 빌드와 문구가 같은 공고만 남긴다. 그래야 숨김 요청을 받은 공고와,
        검수 규칙을 고쳐 지운 문구가 이전 자료로도 공개되지 않는다.
        """
        [new_day_dir] = (output_dir / DAY_DIR).iterdir()
        current_texts = {
            screened_text(notice)
            for name in (CORE_FILE, MORE_FILE)
            for notice in notices_in(read_json(new_day_dir / name))
        }
        for build in self._recent_builds(new_day_dir.name):
            for path, document in build.documents.items():
                write_json(output_dir / path, keep_notices(document, current_texts))
            if not (output_dir / build.static_path).exists():
                static_dir = self._directory / build.static_path
                copy_directory(static_dir, output_dir / build.static_path)

    def save(self, output_dir: Path) -> None:
        """출력 폴더의 빌드를 다음 실행을 위해 보관한다."""
        shutil.rmtree(self._directory, ignore_errors=True)
        for path in [output_dir / DAY_DIR, *output_dir.glob(STATIC_VERSIONS)]:
            copy_directory(path, self._directory / path.name)

    def _recent_builds(self, new_build_id: str) -> list[KeptBuild]:
        """직전 빌드와, KEPT_PERIOD 안에 만든 빌드. 새것부터."""
        new_build_time = read_build_time(new_build_id)
        previous_builds = [
            build for build in self._read_builds() if build.built_at != new_build_time
        ]
        return [
            build
            for build in previous_builds
            if build is previous_builds[0]
            or new_build_time - build.built_at <= KEPT_PERIOD
        ]

    def _read_builds(self) -> list[KeptBuild]:
        """읽을 수 있는 빌드. 새것부터. 자료 형식을 바꾸기 전의 빌드는 버린다."""
        builds = []
        for day_dir in sorted(self._directory.glob(f"{DAY_DIR}/*"), reverse=True):
            try:
                build = KeptBuild.load(day_dir)
                if not (self._directory / build.static_path).is_dir():
                    raise FileNotFoundError(build.static_path)
                builds.append(build)
            except (KeyError, TypeError, ValueError, OSError) as error:
                logger.warning("보관한 빌드 %s 을 버립니다. %r", day_dir.name, error)
        return builds


def screened_text(notice: dict) -> tuple[str | None, ...]:
    """공고 id 와 화면에 나오는 문구. 보호 종료 공고에는 없는 항목이 있다."""
    return tuple(notice.get(field) for field in SCREENED_FIELDS)


def notices_in(document: dict) -> list[dict]:
    """core.json 이나 more.json 에 든 공고. 보호소에는 id 가 없다."""
    lists = [value for value in document.values() if isinstance(value, list)]
    return [item for items in lists for item in items if "id" in item]


def keep_notices(document: dict, texts: set[tuple[str | None, ...]]) -> dict:
    """문구가 texts 에 있는 공고만 남긴 자료. 나머지 항목은 그대로 둔다."""

    def is_kept(item: dict) -> bool:
        return "id" not in item or screened_text(item) in texts

    return {
        name: list(filter(is_kept, value)) if isinstance(value, list) else value
        for name, value in document.items()
    }
