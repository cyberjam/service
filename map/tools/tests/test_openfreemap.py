"""타일을 한 번만 받고 배포본끼리 섞지 않는지 네트워크 없이 확인한다."""

import json
from dataclasses import dataclass, field

import pytest
import requests

from tools.base_map_tiles.openfreemap import TILE_JSON_URL, OpenFreeMap
from tools.base_map_tiles.web_tile import Tile

TILE = Tile(8, 218, 99)


@dataclass
class FakeResponse:
    """requests.Response 에서 도구가 쓰는 부분."""

    content: bytes = b""
    error: Exception | None = None

    def raise_for_status(self) -> None:
        if self.error:
            raise self.error

    def json(self) -> dict:
        return json.loads(self.content)


@dataclass
class FakeSession:
    """배포본의 주소를 알려 주고, 타일 대신 요청받은 주소를 돌려준다."""

    release: str = "20261220"
    tile_error: Exception | None = None
    requested_urls: list[str] = field(default_factory=list)

    def get(self, url: str, timeout: float) -> FakeResponse:
        self.requested_urls.append(url)
        if url == TILE_JSON_URL:
            tile_url = f"https://example.com/{self.release}/{{z}}/{{x}}/{{y}}.pbf"
            return FakeResponse(json.dumps({"tiles": [tile_url]}).encode())
        return FakeResponse(url.encode(), self.tile_error)


def test_tile_is_downloaded_once(tmp_path):
    session = FakeSession()
    server = OpenFreeMap(tmp_path, session)
    tile_url = "https://example.com/20261220/8/218/99.pbf"
    assert [server.read_tile(TILE), server.read_tile(TILE)] == [tile_url.encode()] * 2
    assert session.requested_urls == [TILE_JSON_URL, tile_url]


def test_new_release_is_not_mixed_with_the_old_one(tmp_path):
    old_tile = OpenFreeMap(tmp_path, FakeSession("20261220")).read_tile(TILE)
    new_tile = OpenFreeMap(tmp_path, FakeSession("20261227")).read_tile(TILE)
    assert new_tile != old_tile


def test_failed_download_leaves_no_file(tmp_path):
    session = FakeSession(tile_error=requests.HTTPError("503"))
    with pytest.raises(requests.HTTPError):
        OpenFreeMap(tmp_path, session).read_tile(TILE)
    assert not [*tmp_path.rglob("*.pbf")]
