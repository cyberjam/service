"""최신 배포본의 타일을 읽고 배포본끼리 섞지 않는지 네트워크 없이 확인한다."""

from pathlib import Path
from types import SimpleNamespace

from tools.base_map_tiles.openfreemap import TILE_JSON_URL, OpenFreeMap
from tools.base_map_tiles.web_tile import Tile

TILE = Tile(8, 218, 99)


class FakeDownloads:
    """배포본의 주소를 알려 주고, 타일 대신 요청받은 주소를 저장한다."""

    def __init__(self, directory: Path, release: str) -> None:
        self._directory = directory
        self._release = release
        self.requested_urls = []

    def request(self, url: str) -> SimpleNamespace:
        self.requested_urls.append(url)
        tile_url = f"https://example.com/{self._release}/{{z}}/{{x}}/{{y}}.pbf"
        return SimpleNamespace(json=lambda: {"tiles": [tile_url]})

    def fetch(self, url: str, name: str) -> Path:
        path = self._directory / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(url)
        return path


def test_release_is_checked_once(tmp_path):
    downloads = FakeDownloads(tmp_path, "20261220")
    server = OpenFreeMap(downloads)
    tiles = [server.read_tile(TILE), server.read_tile(TILE)]
    assert tiles == [b"https://example.com/20261220/8/218/99.pbf"] * 2
    assert downloads.requested_urls == [TILE_JSON_URL]


def test_new_release_is_not_mixed_with_the_old_one(tmp_path):
    for release in ("20261220", "20261227"):
        OpenFreeMap(FakeDownloads(tmp_path, release)).read_tile(TILE)
    assert len([*tmp_path.rglob("99.pbf")]) == 2
