"""원자료를 받아 두는 폴더."""

from collections.abc import Callable
from pathlib import Path

import requests
from requests.adapters import HTTPAdapter
from urllib3.util import Retry

TIMEOUT_SECONDS = 30
RETRY = Retry(total=5, backoff_factor=1, status_forcelist=(429, 500, 502, 503, 504))


def create_session() -> requests.Session:
    """서버가 잠시 응답하지 못하면 간격을 늘려 가며 다시 요청하는 세션."""
    session = requests.Session()
    session.mount("https://", HTTPAdapter(max_retries=RETRY))
    return session


class Downloads:
    """원자료를 받아 두는 폴더. 이미 받은 파일은 다시 받지 않는다."""

    def __init__(
        self, directory: Path, session: requests.Session | None = None
    ) -> None:
        self._directory = directory
        self._session = session or create_session()

    def request(self, url: str) -> requests.Response:
        """주소의 내용을 받는다. 파일로 남기지 않는다."""
        response = self._session.get(url, timeout=TIMEOUT_SECONDS)
        response.raise_for_status()
        return response

    def fetch(self, url: str, name: str) -> Path:
        """주소의 파일을 name 으로 저장하고 그 경로를 돌려준다."""
        return self.keep(name, lambda path: path.write_bytes(self.request(url).content))

    def keep(self, name: str, write: Callable[[Path], object]) -> Path:
        """파일이 없으면 write 로 만들고 그 경로를 돌려준다."""
        path = self._directory / name
        if not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            # 쓰다가 끊긴 파일이 다음 실행에 쓰이지 않도록, 다 쓴 뒤에 이름을 바꾼다.
            partial_path = path.with_suffix(".part")
            write(partial_path)
            partial_path.rename(path)
        return path
