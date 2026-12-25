"""공공 서버에서 유기동물 공고, 보호소 목록, 원본 사진을 받는다."""

import logging
import math
import re
import time
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from functools import partial
from http import HTTPStatus
from urllib.parse import quote, unquote

import requests
from requests.adapters import HTTPAdapter

from .settings import REPOSITORY_URL

KST = timezone(timedelta(hours=9), "KST")
# HTTP 헤더에는 한글을 넣을 수 없어 서비스 이름 "구해줘 댕냥쓰"를 로마자로 적는다.
USER_AGENT = f"guhaejwo-daengnyangsseu (+{REPOSITORY_URL})"

API_BASE_URL = "https://apis.data.go.kr/1543061"
ROWS_PER_PAGE = 500
# 수집하는 동안 공고 몇 건이 바뀌는 것은 정상이다.
MIN_RECEIVED_RATIO = 0.98

# 공공 서버에 부담을 주지 않는 동시 요청 수
MAX_CONCURRENT_PAGES = 3
MAX_CONCURRENT_PHOTOS = 16
# (연결, 응답) 제한 시간. API 서버의 https 연결은 1초 안에 되거나 응답 없이 멈춘다.
# 멈춘 연결은 일찍 끊고 다시 시도하는 편이 빠르다.
API_TIMEOUT_SECONDS = (6, 40)
PHOTO_TIMEOUT_SECONDS = 30
API_RETRY_WAITS_SECONDS = (1, 1, 2, 4, 8, 15, 30, 60)

KEY_MASK = "***"
MAX_ERROR_LENGTH = 120
ERROR_MESSAGE_PATTERN = re.compile(
    r'[<"](?:errMsg|returnAuthMsg|resultMsg)[">:\s]+([^<"]+)'
)
PHONE_NUMBER_PATTERN = re.compile(r"\d{3}")

logger = logging.getLogger(__name__)


class PublicDataError(RuntimeError):
    """공공 서버에서 쓸 수 있는 자료를 받지 못했다."""


@dataclass(frozen=True)
class Snapshot:
    """한 번에 수집한 공고와 보호소의 API 원본."""

    collected_at: datetime
    first_day: str
    last_day: str
    rows: list[dict]
    shelters: list[dict]


@dataclass(frozen=True)
class Endpoint:
    """목록 API 의 주소와 행을 구분하는 번호의 필드 이름."""

    label: str
    url: str
    id_field: str


NOTICE_ENDPOINT = Endpoint(
    label="공고",
    url=f"{API_BASE_URL}/abandonmentPublicService_v2/abandonmentPublic_v2",
    id_field="desertionNo",
)
SHELTER_ENDPOINT = Endpoint(
    label="보호소",
    url=f"{API_BASE_URL}/animalShelterSrvc_v2/shelterInfo_v2",
    id_field="careRegNo",
)


def create_session(max_connections: int) -> requests.Session:
    """서비스 이름을 밝히고 연결을 재사용하는 세션을 만든다."""
    session = requests.Session()
    session.headers["User-Agent"] = USER_AGENT
    adapter = HTTPAdapter(pool_maxsize=max_connections)
    session.mount("http://", adapter)
    session.mount("https://", adapter)
    return session


def retry[Result](
    request: Callable[[], Result], waits_seconds: Sequence[float]
) -> Result:
    """실패하면 waits_seconds 의 시간만큼 차례로 대기했다가 다시 요청한다."""
    for wait_seconds in waits_seconds:
        try:
            return request()
        except PublicDataError:
            time.sleep(wait_seconds)
    return request()


def read_page(response: requests.Response) -> dict | None:
    """정상 응답이면 페이지 내용을, 오류 응답이면 None 을 돌려준다."""
    try:
        page = response.json()["response"]["body"]
    except (ValueError, KeyError, TypeError):
        return None
    return page if isinstance(page, dict) and "totalCount" in page else None


def page_rows(page: dict) -> list[dict]:
    """한 페이지의 행 목록. API 는 0건이면 빈 문자열을, 1건이면 객체를 준다."""
    items = page.get("items")
    if not isinstance(items, dict):
        return []
    rows = items.get("item", [])
    return [rows] if isinstance(rows, dict) else rows


def describe_error(response_text: str) -> str:
    """오류 응답에서 원인 문구를 뽑는다. 없으면 응답 앞부분을 쓴다."""
    messages = ERROR_MESSAGE_PATTERN.findall(response_text)
    return " ".join(messages) or response_text[:MAX_ERROR_LENGTH]


def has_contact(shelter: dict) -> bool:
    """관할 시·군·구와 전화번호가 모두 있는 보호소인지 확인한다."""
    phone_number = shelter.get("careTel") or ""
    return bool(shelter.get("orgNm") and PHONE_NUMBER_PATTERN.search(phone_number))


class PublicDataClient:
    """공공데이터포털의 유기동물 API 를 호출한다."""

    def __init__(self, api_key: str, session: requests.Session | None = None) -> None:
        # 포털은 인코딩 키와 디코딩 키를 함께 준다. 어느 쪽을 등록해도 되게 디코딩한다.
        self._api_key = unquote(api_key)
        self._session = session or create_session(MAX_CONCURRENT_PAGES)

    def fetch_snapshot(self, window_days: int) -> Snapshot:
        """최근 window_days 일 안에 발견된 공고와 전국 보호소 목록을 받는다."""
        collected_at = datetime.now(KST)
        first_day = f"{collected_at - timedelta(days=window_days):%Y%m%d}"
        last_day = f"{collected_at:%Y%m%d}"
        return Snapshot(
            collected_at=collected_at,
            first_day=first_day,
            last_day=last_day,
            rows=self._fetch_notices(first_day, last_day),
            shelters=self._fetch_shelters(),
        )

    def _fetch_notices(self, first_day: str, last_day: str) -> list[dict]:
        period = {"bgnde": first_day, "endde": last_day}
        total_count, rows = self._fetch_rows(NOTICE_ENDPOINT, period)
        if len(rows) < total_count * MIN_RECEIVED_RATIO:
            raise PublicDataError(
                f"공고 {total_count}건 중 {len(rows)}건만 받았습니다."
            )
        return rows

    def _fetch_shelters(self) -> list[dict]:
        """관할과 전화번호가 있는 보호소. 부가 정보라 받지 못해도 진행한다."""
        try:
            _, rows = self._fetch_rows(SHELTER_ENDPOINT, {})
        except PublicDataError as error:
            logger.warning("보호소 목록 없이 진행합니다. %s", error)
            return []
        return [row for row in rows if has_contact(row)]

    def _fetch_rows(self, endpoint: Endpoint, filters: dict) -> tuple[int, list[dict]]:
        """모든 페이지를 받아 총 건수와 중복을 제거한 행을 돌려준다."""
        fetch_page = partial(self._fetch_page, endpoint, filters)
        first_page = fetch_page(1)
        total_count = int(first_page["totalCount"])
        page_count = math.ceil(total_count / ROWS_PER_PAGE)
        with ThreadPoolExecutor(MAX_CONCURRENT_PAGES) as executor:
            other_pages = list(executor.map(fetch_page, range(2, page_count + 1)))
        # 수집하는 동안 새 공고가 올라오면 페이지 경계가 밀려 같은 행이 두 번 온다.
        rows_by_id = {
            row[endpoint.id_field]: row
            for page in [first_page, *other_pages]
            for row in page_rows(page)
        }
        return total_count, list(rows_by_id.values())

    def _fetch_page(self, endpoint: Endpoint, filters: dict, page_number: int) -> dict:
        parameters = {
            "serviceKey": self._api_key,
            "_type": "json",
            "numOfRows": ROWS_PER_PAGE,
            "pageNo": page_number,
            **filters,
        }
        return retry(
            partial(self._request_page, endpoint, parameters), API_RETRY_WAITS_SECONDS
        )

    def _request_page(self, endpoint: Endpoint, parameters: dict) -> dict:
        try:
            response = self._session.get(
                endpoint.url, params=parameters, timeout=API_TIMEOUT_SECONDS
            )
        except requests.RequestException as error:
            # 원래 예외의 URL 에 든 인증키가 함께 출력되지 않게 끊는다(from None).
            raise PublicDataError(
                f"{endpoint.label} API 연결 실패: {self._mask_key(str(error))}"
            ) from None
        page = read_page(response)
        if page is None:
            reason = describe_error(self._mask_key(response.text))
            raise PublicDataError(
                f"{endpoint.label} API 오류: HTTP {response.status_code} {reason}"
            )
        return page

    def _mask_key(self, text: str) -> str:
        """인증키의 원문과 URL 인코딩 형태를 모두 가린다."""
        encoded_key = quote(self._api_key, safe="")
        return text.replace(self._api_key, KEY_MASK).replace(encoded_key, KEY_MASK)


class PhotoDownloader:
    """원본 사진 파일을 받는다. 연결을 재사용해 공공 서버의 부담을 줄인다."""

    def __init__(self, session: requests.Session) -> None:
        self._session = session

    def __call__(self, url: str) -> bytes | None:
        """삭제된 원본(404)은 None 으로, 그 밖의 실패는 PublicDataError 로 알린다."""
        try:
            response = self._session.get(url, timeout=PHOTO_TIMEOUT_SECONDS)
        except requests.RequestException as error:
            raise PublicDataError(f"사진 연결 실패: {error}") from error
        if response.status_code == HTTPStatus.NOT_FOUND:
            return None
        if response.status_code != HTTPStatus.OK:
            raise PublicDataError(f"사진 응답 오류: HTTP {response.status_code}")
        return response.content


download_photo = PhotoDownloader(create_session(MAX_CONCURRENT_PHOTOS))
