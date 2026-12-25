"""사진 변환 규칙과 캐시의 갱신·보관·내보내기를 가상 사진으로 확인한다."""

import io
import os
import random
import threading
import time
from collections.abc import Callable
from pathlib import Path

import pytest
from PIL import Image, ImageChops, ImageDraw

from pipeline import photos
from pipeline.photos import PhotoCache, PhotoReport, decode_photo, make_pin
from pipeline.public_api import PublicDataError

NOTICE_ID = "900000000000001"
PIN_FILE = f"face/{NOTICE_ID}.webp"
FIRST_CARD_FILE = f"photo/{NOTICE_ID}-1.webp"
SMALL_SIZE = (320, 240)
DAY_SECONDS = 24 * 60 * 60

ORIENTATION_TAG = 0x0112
TURNED_RIGHT = 6
GPS_TAG = 0x8825
LATITUDE_TAG = 2


class FakeServer:
    """주소별 원본을 돌려주는 가짜 download. 준비하지 않은 주소는 연결에 실패한다."""

    def __init__(self, originals: dict[str, bytes | None]) -> None:
        self.originals = originals
        self.requested_urls: list[str] = []

    def __call__(self, url: str) -> bytes | None:
        self.requested_urls.append(url)
        if url not in self.originals:
            raise PublicDataError("연결 실패")
        return self.originals[url]


class FakeClock:
    """테스트가 직접 움직이는 시계."""

    def __init__(self) -> None:
        self.seconds = 1_800_000_000.0

    def __call__(self) -> float:
        return self.seconds

    def advance(self, seconds: float) -> None:
        self.seconds += seconds


class ConcurrencyMeter:
    """동시에 실행된 작업 수의 최댓값을 잰다."""

    def __init__(self) -> None:
        self.peak = 0
        self._active = 0
        self._lock = threading.Lock()

    def __enter__(self) -> None:
        with self._lock:
            self._active += 1
            self.peak = max(self.peak, self._active)

    def __exit__(self, *error) -> None:
        with self._lock:
            self._active -= 1


@pytest.fixture(autouse=True)
def no_waiting(monkeypatch) -> None:
    monkeypatch.setattr(time, "sleep", lambda seconds: None)


@pytest.fixture
def clock(monkeypatch) -> FakeClock:
    fake_clock = FakeClock()
    monkeypatch.setattr(time, "time", fake_clock)
    monkeypatch.setattr(time, "monotonic", fake_clock)
    return fake_clock


def draw_photo(seed: int, size: tuple[int, int] = SMALL_SIZE) -> Image.Image:
    """seed 마다 밝기 배치가 다른 가상 사진."""
    pixels = random.Random(seed).randbytes(4 * 4 * 3)
    grid = Image.frombytes("RGB", (4, 4), pixels)
    return grid.resize(size, Image.Resampling.BICUBIC)


def encode(photo: Image.Image, image_format: str = "JPEG", **options) -> bytes:
    buffer = io.BytesIO()
    photo.save(buffer, image_format, **options)
    return buffer.getvalue()


def make_originals(*urls: str) -> dict[str, bytes]:
    return {url: encode(draw_photo(seed)) for seed, url in enumerate(urls)}


def make_row(*urls: str, notice_id: str = NOTICE_ID) -> dict:
    photo_fields = {f"popfile{number}": url for number, url in enumerate(urls, 1)}
    return {"desertionNo": notice_id, **photo_fields}


def leave_as_is(photo: Image.Image) -> tuple[Image.Image, int]:
    return photo, 0


def sync(
    directory: Path,
    download: Callable[[str], bytes | None],
    *rows: dict,
    budget_seconds: float = 60,
) -> tuple[PhotoCache, PhotoReport]:
    """실행할 때마다 캐시를 새로 열어, 디스크에 남은 기록만으로 이어 가게 한다."""
    cache = PhotoCache(directory, download=download, blur=leave_as_is)
    return cache, cache.sync(list(rows), budget_seconds)


def stored_files(directory: Path) -> set[str]:
    return {
        path.relative_to(directory).as_posix() for path in directory.rglob("*.webp")
    }


def brightness_gap(photo: Image.Image, other: Image.Image) -> int:
    """두 사진에서 가장 크게 다른 화소의 밝기 차이."""
    _, largest_gap = ImageChops.difference(photo, other).convert("L").getextrema()
    return largest_gap


class TestConversion:
    """원본 한 장을 저장하는 규칙."""

    @pytest.mark.parametrize(
        ("number", "size", "quality"), [(1, (720, 540), 68), (2, (640, 480), 62)]
    )
    def test_first_card_is_larger_and_sharper(self, tmp_path, number, size, quality):
        drawings = [draw_photo(1, (1280, 960)), draw_photo(2, (1280, 960))]
        first, second = [encode(drawing, "PNG") for drawing in drawings]
        server = FakeServer({"first": first, "second": second})

        cache, _ = sync(tmp_path, server, make_row("first", "second"))

        expected_card = drawings[number - 1]
        expected_card.thumbnail(size, Image.Resampling.LANCZOS)
        saved_card = tmp_path / f"photo/{NOTICE_ID}-{number}.webp"
        assert cache.sizes(NOTICE_ID)[number - 1] == expected_card.size == size
        assert saved_card.read_bytes() == encode(expected_card, "WEBP", quality=quality)

    def test_long_side_of_a_portrait_is_its_height(self, tmp_path):
        server = FakeServer({"portrait": encode(draw_photo(1, (960, 1280)))})

        cache, _ = sync(tmp_path, server, make_row("portrait"))

        assert cache.sizes(NOTICE_ID) == [(540, 720)]

    def test_small_photo_is_not_enlarged(self, tmp_path):
        server = FakeServer(make_originals("small"))

        cache, _ = sync(tmp_path, server, make_row("small"))

        assert cache.sizes(NOTICE_ID) == [SMALL_SIZE]

    def test_pin_is_cut_slightly_above_the_center(self):
        photo = Image.new("RGB", (96, 192), "red")
        ImageDraw.Draw(photo).rectangle((0, 40, 95, 136), fill="lime")

        pin = make_pin(photo)

        assert pin.size == (96, 96)
        assert pin.crop((0, 4, 96, 92)).getcolors() == [(96 * 88, (0, 255, 0))]

    def test_saves_the_pin_of_the_first_photo(self, tmp_path):
        server = FakeServer(make_originals("first", "second"))

        sync(tmp_path, server, make_row("first", "second"))

        with Image.open(tmp_path / PIN_FILE) as pin:
            assert (pin.format, pin.size) == ("WEBP", (96, 96))
            assert brightness_gap(pin, make_pin(draw_photo(0))) < 30

    def test_follows_the_shooting_direction(self):
        photo = draw_photo(1)
        exif = Image.Exif()
        exif[ORIENTATION_TAG] = TURNED_RIGHT

        decoded = decode_photo(encode(photo, quality=95, exif=exif))

        upright = photo.transpose(Image.Transpose.ROTATE_270)
        assert decoded.size == upright.size
        assert brightness_gap(decoded, upright) < 10

    def test_saved_photos_do_not_reveal_the_shooting_place(self, tmp_path):
        exif = Image.Exif()
        exif.get_ifd(GPS_TAG)[LATITUDE_TAG] = (37.0, 30.0, 0.0)
        original = encode(draw_photo(1), exif=exif)
        assert Image.open(io.BytesIO(original)).getexif().get_ifd(GPS_TAG)

        sync(tmp_path, FakeServer({"with-place": original}), make_row("with-place"))

        for file_name in (PIN_FILE, FIRST_CARD_FILE):
            with Image.open(tmp_path / file_name) as saved:
                assert not saved.getexif()

    def test_blurs_the_large_photo_before_shrinking_it(self, tmp_path):
        blurred_sizes = []

        def paint_black(photo: Image.Image) -> tuple[Image.Image, int]:
            blurred_sizes.append(photo.size)
            return Image.new("RGB", photo.size), 2

        originals = {"huge": encode(draw_photo(1, (1600, 1200)))}
        cache = PhotoCache(tmp_path, download=FakeServer(originals), blur=paint_black)
        report = cache.sync([make_row("huge")], budget_seconds=60)

        assert blurred_sizes == [(1280, 960)]
        assert report.blurred_faces == 2
        for file_name in (PIN_FILE, FIRST_CARD_FILE):
            with Image.open(tmp_path / file_name) as saved:
                assert saved.convert("L").getextrema() == (0, 0)


class TestSelection:
    """공고 하나에서 보여 줄 사진을 고르는 규칙."""

    def test_uses_at_most_eight_photos(self, tmp_path):
        originals = make_originals(*(f"photo-{number}" for number in range(9)))

        cache, _ = sync(tmp_path, FakeServer(originals), make_row(*originals))

        assert len(cache.sizes(NOTICE_ID)) == 8

    def test_keeps_one_of_nearly_identical_photos(self, tmp_path):
        photo = draw_photo(1)
        originals = {
            "original": encode(photo),
            "smaller": encode(photo.resize((160, 120))),
            "compressed": encode(photo, quality=20),
            "brighter": encode(photo.point(lambda value: value * 0.9 + 25)),
        }

        cache, _ = sync(tmp_path, FakeServer(originals), make_row(*originals))

        assert cache.sizes(NOTICE_ID) == [SMALL_SIZE]

    def test_keeps_photos_that_differ_in_content_or_shape(self, tmp_path):
        photo = draw_photo(1)
        originals = {
            "original": encode(photo),
            "other": encode(draw_photo(2)),
            "square": encode(photo.resize((240, 240))),
        }

        cache, _ = sync(tmp_path, FakeServer(originals), make_row(*originals))

        assert len(cache.sizes(NOTICE_ID)) == 3

    def test_notice_without_photos_has_no_sizes(self, tmp_path):
        cache, report = sync(tmp_path, FakeServer({}), make_row())

        assert cache.sizes(NOTICE_ID) == []
        assert cache.sizes("없는 공고") == []
        assert report.failed_photos == 0


class TestRepeatedRuns:
    """실행을 거듭할 때 다시 받을 사진을 정하는 규칙."""

    def test_unchanged_notice_is_not_requested_again(self, tmp_path):
        server = FakeServer(make_originals("photo"))
        first_cache, _ = sync(tmp_path, server, make_row("photo"))

        second_cache, report = sync(tmp_path, server, make_row("photo"))

        assert server.requested_urls == ["photo"]
        assert report == PhotoReport(0, 0, 0, 0, 0)
        assert second_cache.sizes(NOTICE_ID) == first_cache.sizes(NOTICE_ID)

    def test_changed_urls_replace_every_stored_photo(self, tmp_path):
        server = FakeServer(make_originals("old-1", "old-2", "new"))
        sync(tmp_path, server, make_row("old-1", "old-2"))

        _, report = sync(tmp_path, server, make_row("new"))

        assert report.processed_notices == 1
        assert stored_files(tmp_path) == {PIN_FILE, FIRST_CARD_FILE}
        with Image.open(tmp_path / FIRST_CARD_FILE) as card:
            assert brightness_gap(card, draw_photo(2)) < 30

    def test_temporary_failures_are_retried_within_a_run(self, tmp_path):
        failing_responses = [PublicDataError("연결 끊김"), b"<html>maintenance</html>"]
        photo = encode(draw_photo(1))

        def recover_later(url: str) -> bytes:
            response = failing_responses.pop(0) if failing_responses else photo
            if isinstance(response, Exception):
                raise response
            return response

        cache, report = sync(tmp_path, recover_later, make_row("photo"))

        assert len(cache.sizes(NOTICE_ID)) == 1
        assert report.failed_photos == 0

    def test_partly_received_notice_is_retried_in_the_next_run(self, tmp_path):
        originals = make_originals("intact", "broken")
        server = FakeServer({**originals, "broken": originals["broken"][:500]})
        row = make_row("intact", "broken", "unreachable")

        cache, report = sync(tmp_path, server, row)
        assert (len(cache.sizes(NOTICE_ID)), report.failed_photos) == (1, 2)

        server.originals = {**originals, "unreachable": encode(draw_photo(3))}
        cache, report = sync(tmp_path, server, row)
        assert (len(cache.sizes(NOTICE_ID)), report.failed_photos) == (3, 0)

    def test_photo_is_not_published_until_its_faces_are_checked(self, tmp_path):
        def fail_on_first(photo: Image.Image) -> tuple[Image.Image, int]:
            if not checked_sizes:
                checked_sizes.append(photo.size)
                raise RuntimeError("얼굴 검출 실패")
            return photo, 0

        checked_sizes = []
        server = FakeServer(make_originals("first", "second"))
        row = make_row("first", "second")

        cache = PhotoCache(tmp_path, download=server, blur=fail_on_first)
        report = cache.sync([row], budget_seconds=60)
        assert (len(cache.sizes(NOTICE_ID)), report.failed_photos) == (1, 1)

        cache, report = sync(tmp_path, server, row)
        assert (len(cache.sizes(NOTICE_ID)), report.failed_photos) == (2, 0)

    def test_deleted_original_is_not_requested_again(self, tmp_path):
        server = FakeServer({**make_originals("left"), "deleted": None})
        row = make_row("deleted", "left")

        cache, report = sync(tmp_path, server, row)
        sync(tmp_path, server, row)

        assert server.requested_urls == ["deleted", "left"]
        assert len(cache.sizes(NOTICE_ID)) == 1
        assert (report.missing_photos, report.failed_photos) == (1, 0)

    @pytest.mark.parametrize(
        ("outage", "missing_photos", "failed_photos"),
        [({}, 0, 1), ({"new": None}, 1, 0)],
        ids=["server error", "not found"],
    )
    def test_previous_photos_stay_during_an_outage(
        self, tmp_path, outage, missing_photos, failed_photos
    ):
        """장애가 난 서버는 404 를 주기도 한다. 한 장도 못 받았으면 다시 받는다."""
        server = FakeServer({**make_originals("old"), **outage})
        sync(tmp_path, server, make_row("old"))

        cache, report = sync(tmp_path, server, make_row("new"))
        assert cache.sizes(NOTICE_ID) == [SMALL_SIZE]
        assert stored_files(tmp_path) == {PIN_FILE, FIRST_CARD_FILE}
        assert report.missing_photos == missing_photos
        assert report.failed_photos == failed_photos

        server.originals["new"] = encode(draw_photo(2, (240, 240)))
        cache, _ = sync(tmp_path, server, make_row("new"))
        assert cache.sizes(NOTICE_ID) == [(240, 240)]

    def test_new_processing_version_redoes_every_photo(self, tmp_path, monkeypatch):
        server = FakeServer(make_originals("photo"))
        row = make_row("photo")
        sync(tmp_path, server, row)
        monkeypatch.setattr(photos, "PROCESSING_VERSION", photos.PROCESSING_VERSION + 1)

        cache, report = sync(tmp_path, server, row, budget_seconds=0)
        assert report.postponed_notices == 1
        assert cache.sizes(NOTICE_ID) == [SMALL_SIZE]

        _, report = sync(tmp_path, server, row)
        assert report.processed_notices == 1
        _, report = sync(tmp_path, server, row)
        assert report.processed_notices == 0

    def test_photo_file_lost_from_the_cache_is_downloaded_again(self, tmp_path):
        server = FakeServer(make_originals("photo"))
        sync(tmp_path, server, make_row("photo"))
        (tmp_path / FIRST_CARD_FILE).unlink()

        cache = PhotoCache(tmp_path, download=server, blur=leave_as_is)
        assert cache.sizes(NOTICE_ID) == []

        cache.sync([make_row("photo")], budget_seconds=60)
        assert stored_files(tmp_path) == {PIN_FILE, FIRST_CARD_FILE}


class TestLimits:
    """시간 제한과 동시 요청 제한."""

    def test_postpones_the_rest_when_time_runs_out(self, tmp_path, clock):
        photo = encode(draw_photo(1))
        rows = [make_row("photo", notice_id=str(number)) for number in range(40)]

        def take_ten_seconds(url: str) -> bytes:
            clock.advance(10)
            return photo

        cache, report = sync(tmp_path, take_ten_seconds, *rows, budget_seconds=25)
        assert report.processed_notices > 0
        assert report.postponed_notices > 0
        assert report.processed_notices + report.postponed_notices == len(rows)
        notices_with_photos = [row for row in rows if cache.sizes(row["desertionNo"])]
        assert len(notices_with_photos) == report.processed_notices

        _, next_report = sync(tmp_path, FakeServer({"photo": photo}), *rows)
        assert next_report.processed_notices == report.postponed_notices
        assert next_report.postponed_notices == 0

    def test_does_not_start_another_photo_after_the_time_limit(self, tmp_path, clock):
        requested_urls = []

        def take_ten_seconds(url: str) -> bytes:
            requested_urls.append(url)
            clock.advance(10)
            return encode(draw_photo(len(requested_urls)))

        row = make_row("first", "second", "third")
        cache, report = sync(tmp_path, take_ten_seconds, row, budget_seconds=15)

        assert requested_urls == ["first", "second"]
        assert report.postponed_notices == 1
        assert cache.sizes(NOTICE_ID) == []

    def test_requests_at_most_sixteen_photos_at_once(self, tmp_path):
        photo = encode(draw_photo(1))
        meter = ConcurrencyMeter()
        sixteen_requests_at_once = threading.Barrier(16, timeout=5)

        def download(url: str) -> bytes:
            with meter:
                sixteen_requests_at_once.wait()
                # 제한이 풀려 있다면 그사이에 시작될 요청까지 센다.
                threading.Event().wait(0.1)
            return photo

        rows = [make_row("photo", notice_id=str(number)) for number in range(48)]
        _, report = sync(tmp_path, download, *rows)

        assert report.processed_notices == 48
        assert meter.peak == 16


class TestRetention:
    """목록에서 빠진 공고의 사진을 남기는 기간."""

    def test_photos_are_deleted_two_days_after_the_last_use(self, tmp_path, clock):
        server = FakeServer(make_originals("photo"))
        sync(tmp_path, server, make_row("photo"))

        clock.advance(2 * DAY_SECONDS)
        cache, _ = sync(tmp_path, server)
        assert stored_files(tmp_path) == {PIN_FILE, FIRST_CARD_FILE}
        assert cache.sizes(NOTICE_ID) == [SMALL_SIZE]

        clock.advance(1)
        cache, _ = sync(tmp_path, server)
        assert stored_files(tmp_path) == set()
        assert cache.sizes(NOTICE_ID) == []

    def test_forgotten_notice_is_deleted_without_waiting(self, tmp_path):
        server = FakeServer(make_originals("photo"))
        other_row = make_row("photo", notice_id="900000000000002")
        cache, _ = sync(tmp_path, server, make_row("photo"), other_row)

        cache.forget({NOTICE_ID})
        cache.sync([other_row], budget_seconds=60)

        assert stored_files(tmp_path) == {
            "face/900000000000002.webp",
            "photo/900000000000002-1.webp",
        }

    def test_listed_notice_counts_as_used_in_every_run(self, tmp_path, clock):
        server = FakeServer(make_originals("photo"))
        for _ in range(5):
            sync(tmp_path, server, make_row("photo"))
            clock.advance(DAY_SECONDS)

        sync(tmp_path, server)

        assert stored_files(tmp_path) == {PIN_FILE, FIRST_CARD_FILE}
        assert server.requested_urls == ["photo"]


class TestRecords:
    """photos.json 이 온전하지 않을 때의 복구."""

    @pytest.mark.parametrize(
        "broken_records",
        [
            b"",
            b'{"900000000000001": {"urls": ["pho',
            b"\xff\xfe\x00",
            b"[]",
            b'{"900000000000001": {"u": ["photo"], "z": [[320, 240]], "done": true}}',
            b'{"900000000000001": {"urls": ["photo"], "sizes": [320, 240]}}',
        ],
    )
    def test_broken_records_start_over(self, tmp_path, broken_records, caplog):
        server = FakeServer(make_originals("photo"))
        sync(tmp_path, server, make_row("photo"))
        (tmp_path / "photos.json").write_bytes(broken_records)

        cache, report = sync(tmp_path, server, make_row("photo"))

        assert report.processed_notices == 1
        assert cache.sizes(NOTICE_ID) == [SMALL_SIZE]
        assert "photos.json" in caplog.text

    def test_interrupted_write_keeps_the_previous_records(self, tmp_path, monkeypatch):
        server = FakeServer(make_originals("photo", "other"))
        rows = [make_row("photo"), make_row("other", notice_id="900000000000002")]
        sync(tmp_path, server, rows[0])

        def write_half(path: Path, text: str, **options) -> None:
            path.write_bytes(text.encode()[: len(text) // 2])
            raise OSError("디스크 부족")

        with monkeypatch.context() as patch:
            patch.setattr(Path, "write_text", write_half)
            with pytest.raises(OSError, match="디스크 부족"):
                sync(tmp_path, server, *rows)

        _, report = sync(tmp_path, server, rows[0])
        assert report.processed_notices == 0

    def test_stopped_run_keeps_what_it_recorded(self, tmp_path, monkeypatch):
        """실행 제한 시간에 걸려 중단된 경우."""
        monkeypatch.setattr(photos, "NOTICES_PER_SAVE", 2)
        photo = encode(draw_photo(1))
        rows = [make_row(f"{number}", notice_id=f"{number}") for number in range(5)]

        def stop_at_the_last(url: str) -> bytes:
            if url == "4":
                raise KeyboardInterrupt
            return photo

        with pytest.raises(KeyboardInterrupt):
            sync(tmp_path, stop_at_the_last, *rows)

        server = FakeServer({f"{number}": photo for number in range(5)})
        _, report = sync(tmp_path, server, *rows)
        assert server.requested_urls == ["4"]
        assert report.processed_notices == 1


class TestExport:
    """사이트 폴더로 내보내기."""

    def test_links_every_stored_photo(self, tmp_path):
        cache_dir, site_dir = tmp_path / "cache", tmp_path / "site"
        cache, _ = sync(
            cache_dir, FakeServer(make_originals("photo")), make_row("photo")
        )

        cache.export(site_dir)

        assert stored_files(site_dir) == {PIN_FILE, FIRST_CARD_FILE}
        assert (site_dir / PIN_FILE).samefile(cache_dir / PIN_FILE)

    def test_copies_when_links_are_not_possible(self, tmp_path, monkeypatch):
        def refuse_link(source: str, target: str) -> None:
            raise OSError("다른 디스크")

        monkeypatch.setattr(os, "link", refuse_link)
        cache_dir, site_dir = tmp_path / "cache", tmp_path / "site"
        cache, _ = sync(
            cache_dir, FakeServer(make_originals("photo")), make_row("photo")
        )

        cache.export(site_dir)

        exported, stored = site_dir / PIN_FILE, cache_dir / PIN_FILE
        assert exported.read_bytes() == stored.read_bytes()
        assert not exported.samefile(stored)

    def test_replaces_the_previously_exported_photos(self, tmp_path, clock):
        cache_dir, site_dir = tmp_path / "cache", tmp_path / "site"
        server = FakeServer(make_originals("photo"))
        cache, _ = sync(cache_dir, server, make_row("photo"))
        cache.export(site_dir)

        clock.advance(3 * DAY_SECONDS)
        cache, _ = sync(cache_dir, server)
        cache.export(site_dir)

        assert stored_files(site_dir) == set()
