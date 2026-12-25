"""사진에서 사람 얼굴의 위치를 찾는다.

얼굴 검출 모델은 개·고양이 얼굴도 사람으로 잡는다. 그대로 쓰면 보호자가 동물을
알아볼 수 없으므로 YuNet 은 후보만 찾게 하고, 보호소 사진으로 학습한 분류 모델이
사람으로 판정한 것만 남긴다. 모델의 출처는 models/LICENSE.txt, 분류 모델을 만드는
방법은 tools/train_face_classifier.py 에 있다.
"""

from pathlib import Path
from typing import NamedTuple

import cv2
import numpy as np
from PIL import Image

DETECTOR_FILE = "face_detection_yunet_2023mar.onnx"
CLASSIFIER_FILE = "human_face_classifier.onnx"

# 사진의 긴 변을 이 크기로 맞춰 찾는다. 작은 얼굴은 큰 쪽에서 잡힌다.
DETECTION_SIDES = (480, 960)
CANDIDATE_SCORE = 0.5
OVERLAP_LIMIT = 0.3
MAX_CANDIDATES = 200
# 사진 긴 변의 3%보다 작은 얼굴은 흐리게 하지 않아도 알아볼 수 없다.
MIN_FACE_SHARE = 0.03
# YuNet 의 검출 결과 한 줄: x, y, 너비, 높이, 눈·코·입의 좌표 10개, 점수
DETECTION_FIELDS = 15

CROP_SIDE = 96
# 얼굴 주변을 얼마나 넓게 보느냐에 따라 판정이 흔들리지 않게 두 가지로 보고 평균한다.
CROP_RATIOS = (1.45, 1.75)
# 교차검증에서 동물 사진의 0.06%만 잘못 가린 값. 낮추면 사람을 덜 놓치지만 동물 얼굴을
# 더 자주 가린다. 바꾸면 photos.py 의 PROCESSING_VERSION 도 올린다.
HUMAN_SCORE = 3.0


class Box(NamedTuple):
    """사진 위의 사각형. 단위는 픽셀."""

    left: float
    top: float
    width: float
    height: float


class CandidateDetector:
    """얼굴처럼 보이는 곳을 찾는 YuNet. 동물 얼굴도 함께 찾는다."""

    def __init__(self, model_dir: Path) -> None:
        self._model = cv2.FaceDetectorYN.create(
            str(model_dir / DETECTOR_FILE),
            "",
            (DETECTION_SIDES[0], DETECTION_SIDES[0]),
            CANDIDATE_SCORE,
            OVERLAP_LIMIT,
            MAX_CANDIDATES,
        )

    def find(self, photo: Image.Image) -> list[Box]:
        """점수가 높은 순서의 후보. 두 크기에서 찾은 같은 얼굴은 하나만 남긴다."""
        detections = np.concatenate(
            [self._detect(photo, side) for side in DETECTION_SIDES]
        )
        boxes = [Box(*detection[:4]) for detection in detections.tolist()]
        scores = detections[:, -1].tolist()
        smallest = max(photo.size) * MIN_FACE_SHARE
        return [
            boxes[index]
            for index in cv2.dnn.NMSBoxes(boxes, scores, 0, OVERLAP_LIMIT)
            if max(boxes[index].width, boxes[index].height) >= smallest
        ]

    def _detect(self, photo: Image.Image, long_side: int) -> np.ndarray:
        """좌표를 원래 사진 크기로 되돌린 검출 결과."""
        ratio = long_side / max(photo.size)
        size = tuple(max(1, round(side * ratio)) for side in photo.size)
        resized = photo.resize(size, Image.Resampling.BILINEAR)
        self._model.setInputSize(size)
        _, detections = self._model.detect(_to_bgr(resized))
        if detections is None:
            return np.empty((0, DETECTION_FIELDS), np.float32)
        detections[:, :-1] /= ratio
        return detections


class HumanClassifier:
    """얼굴 후보가 사람인지 가리는 분류 모델."""

    def __init__(self, model_dir: Path) -> None:
        self._model = cv2.dnn.readNetFromONNX(str(model_dir / CLASSIFIER_FILE))

    def is_human(self, photo: Image.Image, box: Box) -> bool:
        return self.score(photo, box) > HUMAN_SCORE

    def score(self, photo: Image.Image, box: Box) -> float:
        """클수록 사람에 가깝다. 좌우를 뒤집은 모습까지 평균한다."""
        crops = np.stack(
            [np.asarray(crop_face(photo, box, ratio)) for ratio in CROP_RATIOS]
        )
        mirrored = crops[:, :, ::-1]
        self._model.setInput(to_model_input(np.concatenate([crops, mirrored])))
        return float(self._model.forward().mean())


class HumanFaceFinder:
    """후보 검출과 사람 판정을 차례로 적용한다."""

    def __init__(self, model_dir: Path) -> None:
        self._detector = CandidateDetector(model_dir)
        self._classifier = HumanClassifier(model_dir)

    def check(self) -> None:
        """두 모델을 한 번씩 실행해 본다. 쓸 수 없으면 예외를 낸다."""
        blank = Image.new("RGB", (CROP_SIDE, CROP_SIDE))
        self._detector.find(blank)
        # 얼굴 후보가 없으면 분류 모델은 실행되지 않으므로 따로 확인한다.
        self._classifier.score(blank, Box(0, 0, *blank.size))

    def find(self, photo: Image.Image) -> list[Box]:
        """사람 얼굴의 위치. photo 는 RGB 이미지다."""
        candidates = self._detector.find(photo)
        return [box for box in candidates if self._classifier.is_human(photo, box)]


def crop_face(
    photo: Image.Image, box: Box, ratio: float, side: int = CROP_SIDE
) -> Image.Image:
    """얼굴을 가운데에 둔 정사각형. ratio 는 얼굴의 몇 배까지 담을지 정한다.

    사진 밖은 검은색으로 채운다.
    """
    reach = max(box.width, box.height) * ratio / 2
    center_x, center_y = box.left + box.width / 2, box.top + box.height / 2
    area = (center_x - reach, center_y - reach, center_x + reach, center_y + reach)
    square = photo.crop(tuple(round(edge) for edge in area))
    return square.resize((side, side), Image.Resampling.BILINEAR)


def to_model_input(images: np.ndarray) -> np.ndarray:
    """(장, 세로, 가로, RGB) 0~255 를 (장, RGB, 세로, 가로) -1~1 로 바꾼다."""
    return images.astype(np.float32).transpose(0, 3, 1, 2) / 127.5 - 1


def _to_bgr(photo: Image.Image) -> np.ndarray:
    return np.ascontiguousarray(np.asarray(photo)[:, :, ::-1])
