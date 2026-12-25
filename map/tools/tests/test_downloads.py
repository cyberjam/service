"""파일을 한 번만 받고, 받다가 끊긴 파일을 다시 쓰지 않는지 네트워크 없이 확인한다."""

from dataclasses import dataclass, field
from pathlib import Path

import pytest
import requests

from tools.downloads import Downloads, create_session

URL = "https://example.com/1.txt"
NAME = "가상 배포본/1.txt"


@dataclass
class FakeResponse:
    """requests.Response 에서 도구가 쓰는 부분."""

    content: bytes
    error: Exception | None

    def raise_for_status(self) -> None:
        if self.error:
            raise self.error


@dataclass
class FakeSession:
    """요청받은 주소를 파일의 내용으로 돌려준다."""

    error: Exception | None = None
    requested_urls: list[str] = field(default_factory=list)

    def get(self, url: str, timeout: float) -> FakeResponse:
        self.requested_urls.append(url)
        return FakeResponse(url.encode(), self.error)


def list_files(directory: Path) -> list[Path]:
    return [path for path in directory.rglob("*") if path.is_file()]


def test_file_is_fetched_once(tmp_path):
    session = FakeSession()
    downloads = Downloads(tmp_path / "아직 없는 폴더", session)
    paths = [downloads.fetch(URL, NAME), downloads.fetch(URL, NAME)]
    assert [path.read_text() for path in paths] == [URL, URL]
    assert session.requested_urls == [URL]


def test_failed_fetch_leaves_no_file(tmp_path):
    session = FakeSession(requests.HTTPError("503"))
    with pytest.raises(requests.HTTPError):
        Downloads(tmp_path, session).fetch(URL, NAME)
    assert list_files(tmp_path) == []


def test_interrupted_file_is_made_again(tmp_path):
    def write_half(path: Path) -> None:
        path.write_text("앞부분")
        raise KeyboardInterrupt

    downloads = Downloads(tmp_path, FakeSession())
    with pytest.raises(KeyboardInterrupt):
        downloads.keep(NAME, write_half)
    path = downloads.keep(NAME, lambda path: path.write_text("전체"))
    assert path.read_text() == "전체"
    assert list_files(tmp_path) == [path]


def test_only_temporary_errors_are_retried():
    retries = create_session().get_adapter(URL).max_retries
    assert retries.is_retry("GET", 503)
    assert not retries.is_retry("GET", 404)
