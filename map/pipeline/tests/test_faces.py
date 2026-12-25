"""얼굴 가리기를 그림으로 확인한다. 실제 사람의 사진은 쓰지 않는다."""

import logging
import sys
import threading
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pytest
from PIL import Image, ImageChops, ImageDraw

from pipeline import faces
from pipeline.face_models import (
    CROP_SIDE,
    Box,
    CandidateDetector,
    HumanClassifier,
    HumanFaceFinder,
    crop_face,
    to_model_input,
)
from pipeline.faces import blur_people

SIZE = (320, 240)
FACE = Box(left=120, top=60, width=60, height=80)
FAR_FROM_FACE = (0, 0, 80, 240)
MAX_MODEL_BYTES = 2_000_000


def draw_pattern(size: tuple[int, int] = SIZE, mode: str = "RGB") -> Image.Image:
    """어느 부분을 흐리게 해도 달라지는 바둑판 무늬."""
    photo = Image.new("RGB", size, (40, 90, 60))
    draw = ImageDraw.Draw(photo)
    for left in range(0, size[0], 8):
        for top in range(left // 8 % 2 * 8, size[1], 16):
            draw.rectangle((left, top, left + 7, top + 7), fill=(230, 200, left % 256))
    return photo.convert(mode)


def draw_dog() -> Image.Image:
    """누런 털, 처진 귀, 검은 코를 가진 강아지."""
    photo = Image.new("RGB", SIZE, (150, 160, 150))
    draw = ImageDraw.Draw(photo)
    draw.ellipse((90, 40, 230, 200), fill=(214, 178, 120))
    draw.ellipse((70, 50, 120, 150), fill=(160, 120, 70))
    draw.ellipse((200, 50, 250, 150), fill=(160, 120, 70))
    draw.ellipse((125, 95, 141, 111), fill=(20, 15, 10))
    draw.ellipse((179, 95, 195, 111), fill=(20, 15, 10))
    draw.ellipse((130, 120, 190, 185), fill=(240, 225, 200))
    draw.ellipse((147, 125, 173, 145), fill=(15, 10, 10))
    return photo


@pytest.fixture(autouse=True)
def _forget_earlier_state(monkeypatch):
    """불러온 모델과 이미 남긴 경고가 다음 테스트에 영향을 주지 않게 한다."""
    monkeypatch.setattr(faces, "_loaded", threading.local())
    faces._warn_once.cache_clear()


@pytest.fixture
def one_face(monkeypatch):
    monkeypatch.setattr(faces, "find_human_faces", lambda photo: [FACE])


@pytest.mark.parametrize(
    "photo",
    [
        draw_pattern(),
        draw_dog(),
        draw_pattern((1280, 960)),
        Image.new("RGB", (1, 1)),
        Image.new("RGB", (700, 20)),
        draw_pattern(mode="L"),
        draw_pattern(mode="RGBA"),
        draw_pattern(mode="P"),
    ],
    ids=["pattern", "dog", "large", "one pixel", "strip", "gray", "alpha", "palette"],
)
def test_photo_without_people_is_returned_untouched(photo, caplog):
    result, count = blur_people(photo)

    assert result is photo
    assert count == 0
    assert caplog.records == []


class TestBlur:
    def test_only_the_face_is_changed(self, one_face):
        photo = draw_pattern()
        original = photo.copy()

        blurred, count = blur_people(photo)

        assert count == 1
        assert ImageChops.difference(photo, original).getbbox() is None
        changed = ImageChops.difference(blurred, original).getbbox()
        assert changed is not None
        assert changed[0] >= FAR_FROM_FACE[2]

    def test_details_of_the_face_disappear(self, one_face):
        area = (130, 70, 170, 130)
        photo = draw_pattern()

        blurred, _ = blur_people(photo)

        def contrast(image: Image.Image) -> int:
            darkest, brightest = image.convert("L").crop(area).getextrema()
            return brightest - darkest

        assert contrast(blurred) < contrast(photo) / 4

    @pytest.mark.parametrize("mode", ["RGB", "RGBA", "L", "P"])
    def test_every_mode_is_supported(self, one_face, mode):
        blurred, count = blur_people(draw_pattern(mode=mode))

        assert count == 1
        assert blurred.size == SIZE

    def test_face_at_the_edge(self, monkeypatch):
        box = Box(left=290, top=-15, width=60, height=70)
        monkeypatch.setattr(faces, "find_human_faces", lambda photo: [box])

        blurred, count = blur_people(draw_pattern())

        assert count == 1
        assert blurred.size == SIZE


class TestFailure:
    def test_missing_models(self, monkeypatch, tmp_path, caplog):
        monkeypatch.setattr(faces, "MODEL_DIR", tmp_path)
        photo = draw_pattern()

        results = [blur_people(photo), blur_people(photo)]

        assert results == [(photo, 0), (photo, 0)]
        assert [record.levelno for record in caplog.records] == [logging.WARNING]

    def test_missing_library(self, monkeypatch, caplog):
        monkeypatch.delitem(sys.modules, "pipeline.face_models")
        monkeypatch.setitem(sys.modules, "cv2", None)
        photo = draw_pattern()

        assert blur_people(photo) == (photo, 0)
        assert "얼굴 가리기를 건너뜁니다" in caplog.text

    def test_warning_goes_to_stderr(self, monkeypatch, tmp_path, capsys):
        monkeypatch.setattr(faces, "MODEL_DIR", tmp_path)
        monkeypatch.setattr(logging.getLogger("pipeline.faces"), "propagate", False)

        blur_people(draw_pattern())

        assert "얼굴 가리기를 건너뜁니다" in capsys.readouterr().err


class TestFinder:
    def test_only_candidates_judged_human_remain(self, monkeypatch):
        dog = FACE._replace(left=10)
        scores = {FACE: 9.0, dog: -9.0}
        monkeypatch.setattr(CandidateDetector, "find", lambda self, photo: list(scores))
        monkeypatch.setattr(
            HumanClassifier, "score", lambda self, photo, box: scores[box]
        )

        assert HumanFaceFinder(faces.MODEL_DIR).find(draw_pattern()) == [FACE]

    def test_classifier_does_not_take_a_pattern_for_a_person(self):
        classifier = HumanClassifier(faces.MODEL_DIR)

        assert not classifier.is_human(draw_pattern(), FACE)
        assert not classifier.is_human(draw_dog(), Box(100, 60, 120, 130))

    def test_photos_are_processed_in_parallel(self, caplog):
        photos = [draw_pattern((300 + 20 * index, 240)) for index in range(8)]

        with ThreadPoolExecutor(4) as executor:
            results = list(executor.map(blur_people, photos))

        assert [count for _, count in results] == [0] * len(photos)
        assert caplog.records == []


class TestCrop:
    def test_face_is_centered(self):
        photo = Image.new("RGB", SIZE)
        ImageDraw.Draw(photo).rectangle((120, 60, 179, 139), fill="white")

        crop = crop_face(photo, FACE, ratio=2)

        assert crop.size == (CROP_SIDE, CROP_SIDE)
        assert crop.getpixel((CROP_SIDE // 2, CROP_SIDE // 2)) == (255, 255, 255)
        assert crop.getpixel((2, CROP_SIDE // 2)) == (0, 0, 0)

    def test_outside_of_the_photo_is_black(self):
        photo = Image.new("RGB", SIZE, "white")

        crop = crop_face(photo, Box(0, 0, 40, 40), ratio=2)

        assert crop.getpixel((1, 1)) == (0, 0, 0)
        assert crop.getpixel((CROP_SIDE - 2, CROP_SIDE - 2)) == (255, 255, 255)

    def test_model_input_ranges_from_minus_one_to_one(self):
        images = np.array([[[[0, 255, 0]]]], np.uint8)

        assert to_model_input(images).ravel().tolist() == [-1, 1, -1]


def test_models_are_small_and_licensed():
    files = list(faces.MODEL_DIR.iterdir())

    assert sum(path.stat().st_size for path in files) < MAX_MODEL_BYTES
    license_text = (faces.MODEL_DIR / "LICENSE.txt").read_text(encoding="utf-8")
    models = [path.name for path in files if path.suffix == ".onnx"]
    assert len(models) == 2
    assert all(name in license_text for name in models)
