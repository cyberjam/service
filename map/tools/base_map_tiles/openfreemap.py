"""OpenFreeMap 의 벡터 타일을 읽는다. 원자료는 OpenStreetMap 이다."""

from functools import cached_property
from urllib.parse import urlsplit

from tools.downloads import Downloads

from .web_tile import Tile

# 최신 배포본의 타일 주소를 알려 주는 파일
TILE_JSON_URL = "https://tiles.openfreemap.org/planet"


class OpenFreeMap:
    """최신 배포본의 타일."""

    def __init__(self, downloads: Downloads) -> None:
        self._downloads = downloads

    def read_tile(self, tile: Tile) -> bytes:
        """타일 하나. 형식은 Mapbox Vector Tile 이다."""
        url = self._tile_url.format(z=tile.zoom, x=tile.x, y=tile.y)
        # 주소에 배포 날짜가 들어 있어 다른 배포본의 타일과 섞이지 않는다.
        name = urlsplit(url).path.lstrip("/")
        return self._downloads.fetch(url, name).read_bytes()

    @cached_property
    def _tile_url(self) -> str:
        """줌과 번호가 들어갈 자리를 {z}, {x}, {y} 로 적은 주소."""
        return self._downloads.request(TILE_JSON_URL).json()["tiles"][0]
