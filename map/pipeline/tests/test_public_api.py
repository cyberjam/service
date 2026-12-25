"""공공 서버 요청의 재시도, 오류 처리, 인증키 가림을 네트워크 없이 확인한다."""

import json
import threading
import time
import traceback
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import timedelta
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest
import requests

from pipeline.api_rows import COMMON_FIELDS
from pipeline.public_api import (
    API_BASE_URL,
    API_RETRY_WAITS_SECONDS,
    KST,
    PhotoDownloader,
    PublicDataClient,
    PublicDataError,
    Snapshot,
    create_session,
    describe_error,
    page_rows,
)

DECODED_KEY = "fake+api/key=="
ENCODED_KEY = "fake%2Bapi%2Fkey%3D%3D"
UNREGISTERED_KEY_RESPONSE = """<OpenAPI_ServiceResponse><cmmMsgHeader>
<errMsg>SERVICE ERROR</errMsg>
<returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg>
</cmmMsgHeader></OpenAPI_ServiceResponse>"""


@dataclass
class FakeResponse:
    """requests.Response 에서 파이프라인이 쓰는 부분."""

    status_code: int = 200
    text: str = ""

    def json(self) -> dict:
        return json.loads(self.text)


@dataclass
class FakeSession:
    """요청마다 respond 의 결과를 돌려주고, 보낸 매개변수를 기록한다."""

    respond: Callable[[str, dict], FakeResponse]

    def __post_init__(self) -> None:
        self.sent_parameters: list[dict] = []

    def get(self, url: str, params: dict | None = None, timeout: float = 0):
        self.sent_parameters.append(params)
        return self.respond(url, params)


@dataclass
class FakeApi:
    """공고와 보호소를 페이지 단위로 돌려주는 가상 API."""

    notices: list[dict]
    shelters: list[dict]
    total_count: int | None = None

    def __call__(self, url: str, params: dict) -> FakeResponse:
        rows = self.shelters if "shelterInfo" in url else self.notices
        start = (params["pageNo"] - 1) * params["numOfRows"]
        page = {
            "items": {"item": rows[start : start + params["numOfRows"]]},
            "totalCount": self.total_count or len(rows),
        }
        return FakeResponse(text=json.dumps({"response": {"body": page}}))


class DisconnectedAdapter(requests.adapters.BaseAdapter):
    """연결에 실패하고, requests 처럼 예외 메시지에 요청 URL 을 넣는다."""

    def send(self, request, **options):
        raise requests.ConnectionError(f"Max retries exceeded with url: {request.url}")

    def close(self) -> None:
        pass


@pytest.fixture(autouse=True)
def waits(monkeypatch) -> list[float]:
    """기다리지 않고, 기다릴 뻔한 시간만 기록한다."""
    recorded_waits: list[float] = []
    monkeypatch.setattr(time, "sleep", recorded_waits.append)
    return recorded_waits


def make_notices(count: int) -> list[dict]:
    fields = dict.fromkeys(COMMON_FIELDS, "예시")
    return [{**fields, "desertionNo": f"{number:015}"} for number in range(count)]


def make_shelter(number: int = 1, **changes) -> dict:
    shelter = {
        "careRegNo": str(number),
        "orgNm": "예시도 가상시",
        "careTel": "000-0000-0000",
    }
    return {**shelter, **changes}


def fetch(respond: Callable) -> Snapshot:
    return PublicDataClient(DECODED_KEY, FakeSession(respond)).fetch_snapshot(30)


def fail_first(failures: list, respond: Callable) -> Callable:
    """failures 를 차례로 겪은 뒤 respond 로 응답한다."""
    remaining_failures = list(failures)

    def respond_after_failures(url: str, params: dict) -> FakeResponse:
        if not remaining_failures:
            return respond(url, params)
        failure = remaining_failures.pop(0)
        if isinstance(failure, Exception):
            raise failure
        return failure

    return respond_after_failures


def test_collects_every_page_within_the_window():
    notices = make_notices(1201)
    session = FakeSession(FakeApi(notices, [make_shelter()]))

    snapshot = PublicDataClient(DECODED_KEY, session).fetch_snapshot(window_days=7)

    assert snapshot.rows == notices
    assert snapshot.shelters == [make_shelter()]
    assert snapshot.collected_at.tzinfo is KST
    assert snapshot.last_day == f"{snapshot.collected_at:%Y%m%d}"
    assert snapshot.first_day == f"{snapshot.collected_at - timedelta(days=7):%Y%m%d}"
    notice_requests = [sent for sent in session.sent_parameters if "bgnde" in sent]
    assert sorted(sent["pageNo"] for sent in notice_requests) == [1, 2, 3]
    assert {(sent["bgnde"], sent["endde"]) for sent in notice_requests} == {
        (snapshot.first_day, snapshot.last_day)
    }


def test_removes_rows_repeated_across_pages():
    notices = make_notices(505)
    shifted_notices = [*notices[:500], *notices[498:]]

    snapshot = fetch(FakeApi(shifted_notices, []))

    assert snapshot.rows == notices


@pytest.mark.parametrize(
    ("items", "expected"),
    [
        ("", []),
        (None, []),
        ({}, []),
        ({"item": {"desertionNo": "1"}}, [{"desertionNo": "1"}]),
        ({"item": [{"desertionNo": "1"}]}, [{"desertionNo": "1"}]),
        ({"item": [{"desertionNo": 1, "weight": None}]}, [{"desertionNo": "1"}]),
    ],
)
def test_reads_rows_in_every_shape_the_api_returns(items, expected):
    assert page_rows({"items": items}) == expected


def test_retries_after_temporary_failures(waits):
    failures = [
        requests.Timeout("응답 없음"),
        FakeResponse(status_code=502, text="Bad Gateway"),
        FakeResponse(text='{"response": {"header": {"resultMsg": "점검 중"}}}'),
    ]

    snapshot = fetch(fail_first(failures, FakeApi(make_notices(3), [])))

    assert snapshot.rows == make_notices(3)
    assert waits == list(API_RETRY_WAITS_SECONDS[: len(failures)])


def test_gives_up_after_the_last_retry(waits):
    session = FakeSession(lambda url, params: FakeResponse(503, "Unavailable"))

    with pytest.raises(PublicDataError, match="공고 API 오류: HTTP 503 Unavailable"):
        PublicDataClient(DECODED_KEY, session).fetch_snapshot(30)

    assert len(session.sent_parameters) == len(API_RETRY_WAITS_SECONDS) + 1
    assert waits == list(API_RETRY_WAITS_SECONDS)


@pytest.mark.parametrize("registered_key", [DECODED_KEY, ENCODED_KEY])
def test_accepts_both_encoded_and_decoded_keys(registered_key):
    session = FakeSession(FakeApi(make_notices(1), []))

    PublicDataClient(registered_key, session).fetch_snapshot(30)

    assert {sent["serviceKey"] for sent in session.sent_parameters} == {DECODED_KEY}


def test_key_is_sent_only_over_an_encrypted_connection():
    assert API_BASE_URL.startswith("https://")


@pytest.mark.parametrize("registered_key", [DECODED_KEY, ENCODED_KEY])
def test_connection_error_hides_the_key_in_the_request_url(registered_key):
    session = requests.Session()
    session.mount(API_BASE_URL, DisconnectedAdapter())

    with pytest.raises(PublicDataError) as raised:
        PublicDataClient(registered_key, session).fetch_snapshot(30)

    printed_error = "".join(traceback.format_exception(raised.value))
    assert "serviceKey=***" in printed_error
    assert DECODED_KEY not in printed_error
    assert ENCODED_KEY not in printed_error


@pytest.mark.parametrize("key_form", [DECODED_KEY, ENCODED_KEY])
@pytest.mark.parametrize("padding_length", [0, 110])
def test_response_error_hides_the_key_even_where_the_text_is_cut(
    key_form, padding_length
):
    text = f"{'x' * padding_length}{key_form} is not registered"

    with pytest.raises(PublicDataError) as raised:
        fetch(lambda url, params: FakeResponse(403, text))

    assert "***" in str(raised.value)
    assert key_form[:4] not in str(raised.value)


@pytest.mark.parametrize(
    ("response_text", "expected"),
    [
        (
            UNREGISTERED_KEY_RESPONSE,
            "SERVICE ERROR SERVICE_KEY_IS_NOT_REGISTERED_ERROR",
        ),
        ('{"response":{"header":{"resultMsg":"DB_ERROR"}}}', "DB_ERROR"),
        ("Unauthorized", "Unauthorized"),
    ],
)
def test_error_message_shows_the_cause(response_text, expected):
    assert describe_error(response_text) == expected


@pytest.mark.parametrize("received_count", [97, 0])
def test_fails_when_too_few_notices_arrive(received_count):
    with pytest.raises(PublicDataError, match=f"100건 중 {received_count}건"):
        fetch(FakeApi(make_notices(received_count), [], total_count=100))


@pytest.mark.parametrize("vanished_field", ["popfile1", "careTel", "noticeEdt"])
def test_fails_when_a_field_disappears_from_most_notices(vanished_field):
    notices = make_notices(10)
    for notice in notices[:2]:
        del notice[vanished_field]

    with pytest.raises(PublicDataError, match=f"대부분에 {vanished_field} 값이"):
        fetch(FakeApi(notices, []))


def test_drops_only_the_notice_without_a_required_value(caplog):
    notices = make_notices(20)
    del notices[0]["noticeEdt"]
    del notices[1]["careTel"]

    snapshot = fetch(FakeApi(notices, []))

    assert snapshot.rows == notices[1:]
    assert f"{notices[0]['desertionNo']} 공고를 제외합니다" in caplog.text
    assert "noticeEdt" in caplog.text


def test_allows_a_few_missing_notices():
    snapshot = fetch(FakeApi(make_notices(98), [], total_count=100))

    assert len(snapshot.rows) == 98


@pytest.mark.parametrize(
    "page",
    [
        {"items": {"item": [{"careNm": "번호 없는 보호소"}]}, "totalCount": 1},
        {"items": "", "totalCount": None},
    ],
)
def test_continues_without_shelters_when_their_format_changes(page):
    api = FakeApi(make_notices(1), [])
    changed_page = FakeResponse(text=json.dumps({"response": {"body": page}}))

    snapshot = fetch(
        lambda url, params: changed_page if "shelterInfo" in url else api(url, params)
    )

    assert snapshot.rows == make_notices(1)
    assert snapshot.shelters == []


def test_continues_without_shelters_when_the_shelter_api_fails(caplog):
    api = FakeApi(make_notices(1), [])

    def respond(url: str, params: dict) -> FakeResponse:
        if "shelterInfo" in url:
            return FakeResponse(500, f"error for {params['serviceKey']}")
        return api(url, params)

    snapshot = fetch(respond)

    assert snapshot.rows == make_notices(1)
    assert snapshot.shelters == []
    assert "보호소 목록 없이 진행합니다" in caplog.text
    assert DECODED_KEY not in caplog.text


def test_keeps_only_shelters_with_district_and_phone_number():
    complete_shelter = make_shelter(1)
    shelters = [
        complete_shelter,
        make_shelter(2, orgNm=""),
        make_shelter(3, careTel="-"),
        {"careRegNo": "4"},
    ]

    assert fetch(FakeApi([], shelters)).shelters == [complete_shelter]


def test_requests_the_remaining_pages_in_parallel():
    api = FakeApi(make_notices(2000), [])
    three_requests_at_once = threading.Barrier(3, timeout=5)

    def respond(url: str, params: dict) -> FakeResponse:
        if params["pageNo"] > 1:
            three_requests_at_once.wait()
        return api(url, params)

    assert len(fetch(respond).rows) == 2000


def test_session_introduces_only_the_service_and_its_repository():
    user_agent = create_session(1).headers["User-Agent"]

    assert user_agent == (
        "guhaejwo-daengnyangsseu (+https://github.com/cyberjam/service)"
    )


class PhotoServer(BaseHTTPRequestHandler):
    """경로에 적힌 상황대로 응답하는 사진 서버."""

    PHOTO = b"photo"

    def do_GET(self) -> None:
        if self.path not in ("/photo.jpg", "/slow.jpg"):
            self.send_error(int(self.path.strip("/")))
            return
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Length", str(len(self.PHOTO)))
        self.end_headers()
        for number in range(len(self.PHOTO)):
            if self.path == "/slow.jpg":
                threading.Event().wait(0.05)
            self.wfile.write(self.PHOTO[number : number + 1])

    def log_message(self, *arguments) -> None:
        """테스트 출력에 접속 기록을 남기지 않는다."""


@pytest.fixture
def photo_server() -> Iterator[str]:
    server = ThreadingHTTPServer(("127.0.0.1", 0), PhotoServer)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}"
    server.shutdown()
    server.server_close()


class TestPhotoDownloader:
    def test_downloads_the_original(self, photo_server):
        download = PhotoDownloader(requests.Session())

        assert download(f"{photo_server}/photo.jpg") == PhotoServer.PHOTO
        assert download(f"{photo_server}/slow.jpg") == PhotoServer.PHOTO

    def test_missing_original_is_not_an_error(self, photo_server):
        assert PhotoDownloader(requests.Session())(f"{photo_server}/404") is None

    def test_failure_is_reported(self, photo_server):
        session = requests.Session()
        session.mount("http://disconnected", DisconnectedAdapter())
        download = PhotoDownloader(session)

        with pytest.raises(PublicDataError, match="HTTP 500"):
            download(f"{photo_server}/500")
        with pytest.raises(PublicDataError, match="사진 연결 실패"):
            download("http://disconnected/photo.jpg")

    def test_slow_transfer_is_cut_off(self, photo_server):
        """조금씩이라도 계속 보내면 연결 제한 시간에는 걸리지 않는다."""
        download = PhotoDownloader(requests.Session(), max_seconds=0.1)

        with pytest.raises(PublicDataError, match="사진 전송이 0.1초를"):
            download(f"{photo_server}/slow.jpg")
