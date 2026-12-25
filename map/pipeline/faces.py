"""사진에서 사람 얼굴을 흐리게 한다. 동물의 얼굴은 그대로 둔다."""

import threading
from pathlib import Path

from PIL import Image

from .face_models import Box, HumanFaceFinder

MODEL_DIR = Path(__file__).with_name("models")

# 검출 상자는 눈썹부터 턱까지라 이마와 귀가 가려지게 넓힌다.
BLUR_MARGIN = 0.25
MOSAIC_SIZE = (5, 5)

# OpenCV 모델은 입력 크기를 기억해 여러 스레드가 함께 쓸 수 없다.
_loaded = threading.local()


def check_models() -> None:
    """얼굴을 가리는 데 쓰는 모델을 실행할 수 없으면 예외를 낸다."""
    _finder().check()


def blur_people(photo: Image.Image) -> tuple[Image.Image, int]:
    """RGB 사진의 사람 얼굴을 흐리게 하고 얼굴 수를 함께 돌려준다."""
    faces = _finder().find(photo)
    return (_blur(photo, faces), len(faces)) if faces else (photo, 0)


def _finder() -> HumanFaceFinder:
    if not hasattr(_loaded, "finder"):
        _loaded.finder = HumanFaceFinder(MODEL_DIR)
    return _loaded.finder


def _blur(photo: Image.Image, faces: list[Box]) -> Image.Image:
    blurred = photo.copy()
    for face in faces:
        area = _widen(face, photo.size)
        blurred.paste(_make_unrecognizable(blurred.crop(area)), area[:2])
    return blurred


def _widen(face: Box, photo_size: tuple[int, int]) -> tuple[int, int, int, int]:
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
