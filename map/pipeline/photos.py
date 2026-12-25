"""공고 사진을 받아 핀 사진과 카드 사진(WebP)으로 줄이고 캐시 폴더에 보관한다."""

import io
import json
import logging
import os
import shutil
import time
from collections.abc import Callable, Collection
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass, replace
from functools import partial
from itertools import batched
from pathlib import Path
from statistics import fmean
from typing import Self

from PIL import Image, ImageOps

from .api_rows import NoticeRow
from .faces import blur_people
from .public_api import MAX_CONCURRENT_PHOTOS, PublicDataError, download_photo, retry

# 크기·품질·얼굴 가림 방식을 바꾸면 1 올린다. 다음 실행부터 모든 사진을 다시 처리한다.
PROCESSING_VERSION = 1
# 이미 열려 있는 화면을 위해 목록에서 빠진 공고의 사진도 이틀 동안 보관한다.
RETENTION_SECONDS = 2 * 24 * 60 * 60

PIN_FOLDER = "face"
CARD_FOLDER = "photo"
RECORDS_FILE = "photos.json"

MAX_PHOTOS_PER_NOTICE = 8
PHOTO_RETRY_WAITS_SECONDS = (1.5, 3)
NOTICES_PER_SAVE = 100

# 얼굴 검출에 충분하면서 메모리를 아끼는 크기
WORKING_SIZE = (1280, 1280)
PIN_SIZE = (96, 96)
# 얼굴은 대개 사진 중앙보다 조금 위에 있다.
PIN_CENTER = (0.5, 0.42)
PIN_QUALITY = 70

BRIGHTNESS_GRID = (16, 16)
ASPECT_RATIO_TOLERANCE = 0.03
BRIGHTNESS_TOLERANCE = 9

Download = Callable[[str], bytes | None]
Blur = Callable[[Image.Image], tuple[Image.Image, int]]
logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class CardFormat:
    """카드 사진의 긴 변 길이와 WebP 품질."""

    long_side: int
    quality: int


FIRST_CARD_FORMAT = CardFormat(long_side=720, quality=68)
OTHER_CARD_FORMAT = CardFormat(long_side=640, quality=62)
CARD_FORMATS = (FIRST_CARD_FORMAT,) + (OTHER_CARD_FORMAT,) * (MAX_PHOTOS_PER_NOTICE - 1)


def photo_paths(notice_id: str, photo_count: int) -> list[str]:
    """출력 폴더 안의 핀 사진과 카드 사진. 화면의 notice.js 가 같은 규칙으로 요청한다."""
    if photo_count == 0:
        return []
    numbers = range(1, photo_count + 1)
    cards = [f"{CARD_FOLDER}/{notice_id}-{number}.webp" for number in numbers]
    return [f"{PIN_FOLDER}/{notice_id}.webp", *cards]


def decode_photo(content: bytes) -> Image.Image:
    """촬영 방향을 바로잡고 작업용 크기로 줄인 RGB 이미지를 만든다."""
    try:
        photo = ImageOps.exif_transpose(Image.open(io.BytesIO(content))).convert("RGB")
    except Exception as error:
        # 손상된 위치에 따라 OSError, SyntaxError, struct.error 등 여러 예외가 발생한다.
        raise PublicDataError(f"사진 파일 손상: {error}") from error
    photo.thumbnail(WORKING_SIZE, Image.Resampling.LANCZOS)
    return photo


def brightness_pattern(photo: Image.Image) -> list[float]:
    """격자별 밝기. 평균을 빼서 전체 밝기만 다른 사진은 같은 값이 나온다."""
    grid = ImageOps.grayscale(photo).resize(BRIGHTNESS_GRID, Image.Resampling.BILINEAR)
    pixels = grid.tobytes()
    average = fmean(pixels)
    return [pixel - average for pixel in pixels]


def look_alike(photo: Image.Image, other: Image.Image) -> bool:
    """가로세로 비율과 밝기 배치가 비슷해 거의 같은 사진인지 확인한다."""
    aspect_ratio_gap = abs(photo.width / photo.height - other.width / other.height)
    if aspect_ratio_gap >= ASPECT_RATIO_TOLERANCE:
        return False
    patterns = zip(brightness_pattern(photo), brightness_pattern(other))
    return fmean(abs(mine - theirs) for mine, theirs in patterns) < BRIGHTNESS_TOLERANCE


def without_near_duplicates(photos: list[Image.Image]) -> list[Image.Image]:
    """앞에 나온 사진과 거의 같은 사진을 제외한다."""
    distinct_photos: list[Image.Image] = []
    for photo in photos:
        if not any(look_alike(photo, earlier) for earlier in distinct_photos):
            distinct_photos.append(photo)
    return distinct_photos


def make_card(photo: Image.Image, card_format: CardFormat) -> Image.Image:
    """카드 사진 크기로 줄인다. 작은 사진은 키우지 않는다."""
    card = photo.copy()
    max_size = (card_format.long_side, card_format.long_side)
    card.thumbnail(max_size, Image.Resampling.LANCZOS)
    return card


def make_pin(card: Image.Image) -> Image.Image:
    """지도 핀에 넣을 정사각형 사진을 잘라 낸다."""
    return ImageOps.fit(card, PIN_SIZE, Image.Resampling.LANCZOS, centering=PIN_CENTER)


@dataclass(frozen=True)
class NoticeSource:
    """공고 번호와 원본 사진 주소."""

    notice_id: str
    urls: list[str]

    @classmethod
    def from_row(cls, row: NoticeRow) -> Self:
        """API 원본 행에서 비어 있지 않은 사진 주소를 모은다."""
        fields = [f"popfile{number}" for number in range(1, MAX_PHOTOS_PER_NOTICE + 1)]
        return cls(
            notice_id=row["desertionNo"],
            urls=[row[field] for field in fields if row.get(field)],
        )


@dataclass(frozen=True)
class PhotoRecord:
    """공고 하나의 사진 처리 기록. photos.json 의 한 항목이다."""

    urls: list[str]
    sizes: list[tuple[int, int]]
    is_complete: bool
    processing_version: int
    last_used_at: float

    @classmethod
    def from_json(cls, entry: dict) -> Self:
        """저장된 항목을 읽는다. 형식이 다르면 KeyError·TypeError·ValueError 를 낸다."""
        return cls(
            urls=[str(url) for url in entry["urls"]],
            sizes=[(int(width), int(height)) for width, height in entry["sizes"]],
            is_complete=bool(entry["is_complete"]),
            processing_version=int(entry["processing_version"]),
            last_used_at=float(entry["last_used_at"]),
        )

    def covers(self, source: NoticeSource) -> bool:
        """원본과 처리 방식이 그대로여서 다시 받지 않아도 되는지 확인한다."""
        return (
            self.is_complete
            and self.urls == source.urls
            and self.processing_version == PROCESSING_VERSION
        )


def read_records(path: Path) -> dict[str, PhotoRecord]:
    """공고별 기록을 읽는다. 깨졌거나 형식이 다르면 처음부터 다시 받게 한다."""
    if not path.exists():
        return {}
    try:
        entries = json.loads(path.read_text(encoding="utf-8"))
        return {
            notice_id: PhotoRecord.from_json(entry)
            for notice_id, entry in entries.items()
        }
    except (AttributeError, KeyError, TypeError, ValueError) as error:
        logger.warning("%s 을 읽지 못해 사진을 다시 받습니다. %r", path.name, error)
        return {}


def write_records(path: Path, records: dict[str, PhotoRecord]) -> None:
    """임시 파일에 쓴 뒤 교체해, 도중에 끊겨도 이전 기록이 남게 한다."""
    entries = {notice_id: asdict(record) for notice_id, record in records.items()}
    temporary_path = path.with_suffix(".tmp")
    temporary_path.write_text(json.dumps(entries), encoding="utf-8")
    temporary_path.replace(path)


@dataclass(frozen=True)
class Downloads:
    """공고 하나의 원본을 받은 결과. 원본이 없는 사진(404)은 실패와 따로 센다."""

    photos: list[Image.Image]
    missing_count: int
    failed_count: int


@dataclass(frozen=True)
class ProcessedNotice:
    """공고 하나의 사진을 저장한 결과. 받지 못했거나 얼굴을 확인하지 못하면 실패다."""

    source: NoticeSource
    sizes: list[tuple[int, int]]
    missing_photos: int
    failed_photos: int
    blurred_faces: int

    @property
    def received_nothing(self) -> bool:
        """한 장도 받지 못했는지 확인한다. 서버 장애일 때도 404 가 올 수 있다."""
        return bool(self.source.urls) and not self.sizes

    def to_record(self, used_at: float) -> PhotoRecord:
        """실패한 사진이 있으면 다음 실행에서 다시 받도록 미완료로 남긴다."""
        return PhotoRecord(
            urls=self.source.urls,
            sizes=self.sizes,
            is_complete=self.failed_photos == 0,
            processing_version=PROCESSING_VERSION,
            last_used_at=used_at,
        )


@dataclass(frozen=True)
class PhotoReport:
    """사진 단계 전체의 결과."""

    processed_notices: int
    postponed_notices: int
    missing_photos: int
    failed_photos: int
    blurred_faces: int


def link_or_copy(source: str, target: str) -> None:
    """용량과 시간을 아끼려고 하드링크를 만들고, 디스크가 달라 안 되면 복사한다."""
    try:
        os.link(source, target)
    except OSError:
        shutil.copy2(source, target)


class PhotoCache:
    """공고 사진 보관소. 공고가 그대로면 사진을 다시 받지 않는다."""

    def __init__(
        self,
        directory: Path,
        download: Download = download_photo,
        blur: Blur = blur_people,
    ) -> None:
        self._directory = directory
        self._folders = (directory / PIN_FOLDER, directory / CARD_FOLDER)
        self._records_path = directory / RECORDS_FILE
        self._download = download
        self._blur = blur
        for folder in self._folders:
            folder.mkdir(parents=True, exist_ok=True)
        self._records = self._load_intact_records()

    def sync(self, rows: list[NoticeRow], budget_seconds: float) -> PhotoReport:
        """캐시를 공고 목록에 맞춘다. 시간이 다 되면 나머지는 다음 실행으로 이월한다."""
        sources = [NoticeSource.from_row(row) for row in rows]
        outdated = [source for source in sources if not self._is_current(source)]
        process = partial(self._process, deadline=time.monotonic() + budget_seconds)
        processed: list[ProcessedNotice] = []
        with ThreadPoolExecutor(MAX_CONCURRENT_PHOTOS) as executor:
            results = executor.map(process, outdated)
            for batch in batched(results, NOTICES_PER_SAVE):
                finished = [result for result in batch if result is not None]
                self._record(finished)
                processed += finished
        self._drop_unused_records(sources)
        self._delete_unrecorded_photos()
        return PhotoReport(
            processed_notices=len(processed),
            postponed_notices=len(outdated) - len(processed),
            missing_photos=sum(notice.missing_photos for notice in processed),
            failed_photos=sum(notice.failed_photos for notice in processed),
            blurred_faces=sum(notice.blurred_faces for notice in processed),
        )

    def forget(self, notice_ids: Collection[str]) -> None:
        """보관 기간이 남았어도 다음 sync 에서 해당 공고의 사진을 지우게 한다."""
        self._records = {
            notice_id: record
            for notice_id, record in self._records.items()
            if notice_id not in notice_ids
        }

    def sizes(self, notice_id: str) -> list[tuple[int, int]]:
        """카드 사진의 (너비, 높이) 목록을 돌려준다. 사진이 없으면 비어 있다."""
        record = self._records.get(notice_id)
        return list(record.sizes) if record else []

    def export(self, output_dir: Path) -> None:
        """보관 중인 사진 전체를 사이트 폴더의 face/, photo/ 로 내보낸다."""
        for folder in self._folders:
            target = output_dir / folder.name
            shutil.rmtree(target, ignore_errors=True)
            shutil.copytree(folder, target, copy_function=link_or_copy)

    def _load_intact_records(self) -> dict[str, PhotoRecord]:
        """사진 파일이 사라진 공고의 기록은 버려 다시 받게 한다."""
        return {
            notice_id: record
            for notice_id, record in read_records(self._records_path).items()
            if all(path.exists() for path in self._recorded_paths(notice_id, record))
        }

    def _is_current(self, source: NoticeSource) -> bool:
        record = self._records.get(source.notice_id)
        return record is not None and record.covers(source)

    def _process(self, source: NoticeSource, deadline: float) -> ProcessedNotice | None:
        """공고 하나의 사진을 받아 저장한다. 시간이 모자라면 None 을 돌려준다."""
        downloads = self._download_all(source.urls, deadline)
        if downloads is None:
            return None
        distinct_photos = without_near_duplicates(downloads.photos)
        # 작은 얼굴도 찾도록 카드 크기로 줄이기 전에 가린다.
        blurred = self._blur_all(source.notice_id, distinct_photos)
        cards = [
            make_card(photo, card_format)
            for (photo, _), card_format in zip(blurred, CARD_FORMATS)
        ]
        self._write_photos(source.notice_id, cards)
        return ProcessedNotice(
            source=source,
            sizes=[card.size for card in cards],
            missing_photos=downloads.missing_count,
            failed_photos=downloads.failed_count + len(distinct_photos) - len(blurred),
            blurred_faces=sum(face_count for _, face_count in blurred),
        )

    def _download_all(self, urls: list[str], deadline: float) -> Downloads | None:
        """원본을 차례로 받는다. 도중에 시간이 다 되면 None 을 돌려준다."""
        received = []
        failed_count = 0
        for url in urls:
            # 서버가 느려도 시간 제한을 크게 넘기지 않게 한 장마다 확인한다.
            if time.monotonic() >= deadline:
                return None
            fetch = partial(self._fetch_photo, url)
            try:
                received.append(retry(fetch, PHOTO_RETRY_WAITS_SECONDS))
            except PublicDataError as error:
                logger.warning("사진을 받지 못했습니다. %s %s", url, error)
                failed_count += 1
        photos = [photo for photo in received if photo is not None]
        return Downloads(photos, len(received) - len(photos), failed_count)

    def _fetch_photo(self, url: str) -> Image.Image | None:
        content = self._download(url)
        return None if content is None else decode_photo(content)

    def _blur_all(
        self, notice_id: str, photos: list[Image.Image]
    ) -> list[tuple[Image.Image, int]]:
        """얼굴을 가린 사진과 얼굴 수. 얼굴을 확인하지 못한 사진은 공개하지 않는다."""
        blurred = []
        for photo in photos:
            try:
                blurred.append(self._blur(photo))
            # OpenCV 는 상황마다 다른 예외를 낸다. 사진 한 장 때문에 갱신을 멈추지 않는다.
            except Exception as error:  # noqa: BLE001
                message = "%s 공고의 사진을 뺍니다. 얼굴을 확인하지 못했습니다. %r"
                logger.warning(message, notice_id, error)
        return blurred

    def _write_photos(self, notice_id: str, cards: list[Image.Image]) -> None:
        if not cards:
            return
        pin_path, *card_paths = self._stored_paths(notice_id, len(cards))
        make_pin(cards[0]).save(pin_path, quality=PIN_QUALITY)
        for card, card_path, card_format in zip(cards, card_paths, CARD_FORMATS):
            card.save(card_path, quality=card_format.quality)

    def _stored_paths(self, notice_id: str, photo_count: int) -> list[Path]:
        return [self._directory / path for path in photo_paths(notice_id, photo_count)]

    def _recorded_paths(self, notice_id: str, record: PhotoRecord) -> list[Path]:
        return self._stored_paths(notice_id, len(record.sizes))

    def _record(self, processed: list[ProcessedNotice]) -> None:
        """처리한 결과를 저장한다. 도중에 중단돼도 다음 실행에서 이어받게 한다."""
        now = time.time()
        self._records |= {
            notice.source.notice_id: notice.to_record(now)
            for notice in processed
            # 기록하지 않으면 기존 사진을 그대로 쓰고, 다음 실행에서 다시 받는다.
            if not notice.received_nothing
        }
        write_records(self._records_path, self._records)

    def _drop_unused_records(self, sources: list[NoticeSource]) -> None:
        """목록에 있는 공고의 사용 시각을 갱신하고, 보관 기간이 지난 기록을 버린다."""
        now = time.time()
        used_ids = self._records.keys() & {source.notice_id for source in sources}
        used_records = {
            notice_id: replace(self._records[notice_id], last_used_at=now)
            for notice_id in used_ids
        }
        self._records = {
            notice_id: record
            for notice_id, record in (self._records | used_records).items()
            if now - record.last_used_at <= RETENTION_SECONDS
        }
        write_records(self._records_path, self._records)

    def _delete_unrecorded_photos(self) -> None:
        """보관 기간이 지난 사진과, 원본 수가 줄어 남은 사진을 삭제한다."""
        recorded = {
            path
            for notice_id, record in self._records.items()
            for path in self._recorded_paths(notice_id, record)
        }
        stored = {path for folder in self._folders for path in folder.iterdir()}
        for path in stored - recorded:
            path.unlink()
