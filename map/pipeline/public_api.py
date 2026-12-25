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
from urllib3.exceptions import HTTPError

from .api_rows import (
    NoticeRow,
    ShelterRow,
    find_vanished_fields,
    missing_required_fields,
)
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
API_TIMEOUT_SECONDS = (3, 40)
PHOTO_TIMEOUT_SECONDS = 30
# 조금씩 계속 보내는 서버에서는 위의 제한에 걸리지 않으므로 한 장의 전체 시간도 제한한다.
MAX_PHOTO_SECONDS = 60
PHOTO_CHUNK_BYTES = 64 * 1024
# 연결이 절반 넘게 멈추는 날이 있어 10분 동안 다시 시도한다.
API_RETRY_WAITS_SECONDS = (1, 1, 2, 2, 4, 4, 8, 8, 15, 15, 30, 30, *[60] * 8)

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
    rows: list[NoticeRow]
    shelters: list[ShelterRow]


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
    is_valid = isinstance(page, dict) and str(page.get("totalCount")).isdigit()
    return page if is_valid else None


def page_rows(page: dict) -> list[dict[str, str]]:
    """한 페이지의 행 목록. API 는 0건이면 빈 문자열을, 1건이면 객체를 준다."""
    items = page.get("items")
    if not isinstance(items, dict):
        return []
    rows = items.get("item", [])
    return [
        _to_text_values(row) for row in ([rows] if isinstance(rows, dict) else rows)
    ]


def _to_text_values(row: dict) -> dict[str, str]:
    """숫자로 온 값도 문자열로 통일한다."""
    return {field: str(value) for field, value in row.items() if value is not None}


def describe_error(response_text: str) -> str:
    """오류 응답에서 원인 문구를 뽑는다. 없으면 응답 앞부분을 쓴다."""
    messages = ERROR_MESSAGE_PATTERN.findall(response_text)
    return " ".join(messages) or response_text[:MAX_ERROR_LENGTH]


def drop_incomplete(rows: list[NoticeRow]) -> list[NoticeRow]:
    """필수 값이 빠진 공고만 뺀다. 한 건 때문에 전체 갱신을 멈추지 않는다."""
    complete_rows = []
    for row in rows:
        missing_fields = missing_required_fields(row)
        if missing_fields:
            message = "%s 공고를 제외합니다. 비어 있는 값: %s"
            logger.warning(message, row["desertionNo"], ", ".join(missing_fields))
        else:
            complete_rows.append(row)
    return complete_rows


def has_contact(shelter: ShelterRow) -> bool:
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

    def _fetch_notices(self, first_day: str, last_day: str) -> list[NoticeRow]:
        period = {"bgnde": first_day, "endde": last_day}
        total_count, rows = self._fetch_rows(NOTICE_ENDPOINT, period)
        if len(rows) < total_count * MIN_RECEIVED_RATIO:
            raise PublicDataError(
                f"공고 {total_count}건 중 {len(rows)}건만 받았습니다."
            )
        vanished_fields = find_vanished_fields(rows)
        if vanished_fields:
            raise PublicDataError(
                f"공고 {len(rows)}건의 대부분에 {', '.join(vanished_fields)} 값이 "
                "없습니다. API 의 응답 형식이 바뀌었는지 확인하세요."
            )
        return drop_incomplete(rows)

    def _fetch_shelters(self) -> list[ShelterRow]:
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
            if endpoint.id_field in row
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

    def __init__(
        self, session: requests.Session, max_seconds: float = MAX_PHOTO_SECONDS
    ) -> None:
        self._session = session
        self._max_seconds = max_seconds

    def __call__(self, url: str) -> bytes | None:
        """원본이 없으면(404) None 을, 그 밖의 실패는 PublicDataError 를 낸다."""
        try:
            with self._session.get(
                url, timeout=PHOTO_TIMEOUT_SECONDS, stream=True
            ) as response:
                if response.status_code == HTTPStatus.NOT_FOUND:
                    return None
                if response.status_code != HTTPStatus.OK:
                    raise PublicDataError(
                        f"사진 응답 오류: HTTP {response.status_code}"
                    )
                return self._read_body(response)
        except (requests.RequestException, HTTPError) as error:
            raise PublicDataError(f"사진 연결 실패: {error}") from error

    def _read_body(self, response: requests.Response) -> bytes:
        deadline = time.monotonic() + self._max_seconds
        chunks = []
        # read1 은 도착한 만큼만 돌려주므로 느린 서버에서도 시간을 확인할 수 있다.
        while chunk := response.raw.read1(PHOTO_CHUNK_BYTES, decode_content=True):
            if time.monotonic() > deadline:
                raise PublicDataError(
                    f"사진 전송이 {self._max_seconds}초를 넘었습니다."
                )
            chunks.append(chunk)
        return b"".join(chunks)


download_photo = PhotoDownloader(create_session(MAX_CONCURRENT_PHOTOS))
