"""OpenFreeMap 에서 벡터 타일을 받는다. 원자료는 OpenStreetMap 이다."""

from functools import cached_property
from pathlib import Path
from urllib.parse import urlsplit

import requests
from requests.adapters import HTTPAdapter
from urllib3.util import Retry

from .web_tile import Tile

# 최신 배포본의 타일 주소를 알려 주는 파일
TILE_JSON_URL = "https://tiles.openfreemap.org/planet"
TIMEOUT_SECONDS = 30
RETRY = Retry(total=5, backoff_factor=1, status_forcelist=(429, 500, 502, 503, 504))


def create_session() -> requests.Session:
    """서버가 잠시 응답하지 못하면 간격을 늘려 가며 다시 요청하는 세션."""
    session = requests.Session()
    session.mount("https://", HTTPAdapter(max_retries=RETRY))
    return session


class OpenFreeMap:
    """최신 배포본의 타일. 이미 받은 타일은 다시 받지 않는다."""

    def __init__(
        self, directory: Path, session: requests.Session | None = None
    ) -> None:
        self._directory = directory
        self._session = session or create_session()

    def read_tile(self, tile: Tile) -> bytes:
        """타일 하나. 형식은 Mapbox Vector Tile 이다."""
        url = self._tile_url.format(z=tile.zoom, x=tile.x, y=tile.y)
        # 주소에 배포 날짜가 들어 있어 다른 배포본의 타일과 섞이지 않는다.
        path = self._directory / urlsplit(url).path.lstrip("/")
        if not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(self._get(url).content)
        return path.read_bytes()

    @cached_property
    def _tile_url(self) -> str:
        """줌과 번호가 들어갈 자리를 {z}, {x}, {y} 로 적은 주소."""
        return self._get(TILE_JSON_URL).json()["tiles"][0]

    def _get(self, url: str) -> requests.Response:
        response = self._session.get(url, timeout=TIMEOUT_SECONDS)
        response.raise_for_status()
        return response
