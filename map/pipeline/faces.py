"""사진에서 사람 얼굴을 흐리게 한다. 동물의 얼굴은 그대로 둔다."""

import logging
import threading
from functools import cache
from pathlib import Path
from typing import TYPE_CHECKING

from PIL import Image

if TYPE_CHECKING:
    from .face_models import Box

MODEL_DIR = Path(__file__).with_name("models")

# 검출 상자는 눈썹부터 턱까지라 이마와 귀가 가려지게 넓힌다.
BLUR_MARGIN = 0.25
MOSAIC_SIZE = (5, 5)
EDITABLE_MODES = ("RGB", "RGBA", "L")

logger = logging.getLogger(__name__)
# OpenCV 모델은 입력 크기를 기억해 여러 스레드가 함께 쓸 수 없다.
_loaded = threading.local()


def blur_people(photo: Image.Image) -> tuple[Image.Image, int]:
    """사람 얼굴을 흐리게 한 사진과 얼굴 수. 얼굴이 없으면 받은 사진을 그대로 준다.

    라이브러리나 모델에 문제가 있어도 예외를 내지 않고 경고만 남긴다.
    """
    try:
        faces = find_human_faces(photo)
        return (_blur(photo, faces), len(faces)) if faces else (photo, 0)
    # OpenCV 는 상황마다 다른 예외를 낸다. 사진 한 장 때문에 갱신을 멈추지 않는다.
    except Exception as error:  # noqa: BLE001
        _warn_once(f"얼굴 가리기를 건너뜁니다. {type(error).__name__}: {error}")
        return photo, 0


def find_human_faces(photo: Image.Image) -> list["Box"]:
    """사람 얼굴의 위치."""
    # OpenCV 가 없어도 이 모듈은 불러올 수 있어야 한다.
    from .face_models import HumanFaceFinder

    if not hasattr(_loaded, "finder"):
        _loaded.finder = HumanFaceFinder(MODEL_DIR)
    return _loaded.finder.find(photo.convert("RGB"))


def _blur(photo: Image.Image, faces: list["Box"]) -> Image.Image:
    is_editable = photo.mode in EDITABLE_MODES
    blurred = photo.copy() if is_editable else photo.convert("RGB")
    for face in faces:
        area = _widen(face, photo.size)
        blurred.paste(_make_unrecognizable(blurred.crop(area)), area[:2])
    return blurred


def _widen(face: "Box", photo_size: tuple[int, int]) -> tuple[int, int, int, int]:
    """이마와 턱까지 넓히되 사진 밖으로 나가지 않는 (좌, 상, 우, 하)."""
    margin_x, margin_y = face.width * BLUR_MARGIN, face.height * BLUR_MARGIN
    return (
        max(0, int(face.left - margin_x)),
        max(0, int(face.top - margin_y)),
        min(photo_size[0], int(face.left + face.width + margin_x) + 1),
        min(photo_size[1], int(face.top + face.height + margin_y) + 1),
    )


def _make_unrecognizable(face: Image.Image) -> Image.Image:
    """몇 칸의 평균 색만 남겨 원래 얼굴을 되살릴 수 없게 한다."""
    mosaic = face.resize(MOSAIC_SIZE, Image.Resampling.BOX)
    return mosaic.resize(face.size, Image.Resampling.BICUBIC)


@cache
def _warn_once(message: str) -> None:
    """같은 경고가 사진 수만큼 쌓이지 않게 한다."""
    logger.warning(message)
