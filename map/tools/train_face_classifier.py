"""사람 얼굴 분류 모델(pipeline/models/human_face_classifier.onnx)을 학습한다.

보호소 사진에는 사람 얼굴이 거의 없어서, FairFace 의 얼굴 사진을 작고 흐리게 바꾸고
마스크와 모자를 그려 넣어 사람 자료로 쓴다.

준비: pip install -r requirements.txt torch==2.16.0 timm==1.0.32 onnx==1.24.0
- 사람: Hugging Face 의 HuggingFaceM4/FairFace(CC BY 4.0), 1.25/validation-*.parquet
- 동물: 사람 얼굴이 없는 보호소 사진 폴더. 파이프라인의 .cache/photos/photo 를 쓴다.
  파일 이름의 앞 5자리(시군구)로 보호소를 구분한다.

실행: map 폴더에서 python -m tools.train_face_classifier 사람.parquet 동물_폴더
교차검증 결과를 보고 점수의 문턱을 pipeline/face_models.py 의 HUMAN_SCORE 에 적는다.
"""

import argparse
import io
import random
from collections.abc import Callable, Iterable, Iterator
from concurrent.futures import ProcessPoolExecutor
from functools import cache
from itertools import chain
from pathlib import Path
from typing import NamedTuple, Self

import numpy as np
import timm
import torch
from PIL import Image, ImageDraw
from pyarrow import parquet
from torch import nn
from torch.nn import functional

from pipeline import face_models
from pipeline.face_models import CROP_RATIOS, CROP_SIDE, Box, to_model_input
from pipeline.faces import MODEL_DIR
from pipeline.photos import decode_photo

BACKBONE = "mobilenetv4_conv_small_050.e3000_r224_in1k"
BACKBONE_CHANNELS = 480
# 학습하면서 다시 자르고 돌릴 수 있게 판정할 때보다 넓고 크게 저장한다.
STORED_RATIO = 2.2
STORED_SIDE = 128

FACE_SIZES = (32, 480)
VARIANTS_PER_PORTRAIT = 2
# 얼굴 상자의 왼쪽 위가 (0, 0), 오른쪽 아래가 (1, 1)인 좌표
MASK = ((0.02, 0.52), (0.5, 0.45), (0.98, 0.52), (0.8, 1), (0.2, 1))
HAT = ((-0.15, 0.15), (1.15, 0.15), (1.05, -0.6), (-0.05, -0.6))
DISGUISES = ((), (), (), (MASK,), (MASK,), (HAT,), (MASK, HAT))
CLOTH_COLORS = ("#f5f5f5", "#1c1c20", "#a5cdee", "#f0beca", "#1e283c", "#782828")
CUT_CHANCE = 0.3

FOLDS = 3
ROUNDS = 4
STEPS_PER_ROUND = 300
BATCH_SIZE = 128
LEARNING_RATE = 1.2e-3
# 동물 얼굴을 흐리게 하는 실수가 사람을 놓치는 실수보다 해롭다.
HUMAN_LOSS_WEIGHT = 0.4
HARD_SCORE = -3
HARD_SAMPLE_WEIGHT = 8

FacePhoto = tuple[Image.Image, Box]
Crop = tuple[np.ndarray, str]


class Samples(NamedTuple):
    """잘라 둔 얼굴 후보와 그 출처(사진 이름)."""

    images: np.ndarray
    sources: np.ndarray

    def pick(self, chosen: np.ndarray) -> Self:
        """고른 후보만 남긴다."""
        return self._make(part[chosen] for part in self)

    def in_fold(self, fold: int) -> np.ndarray:
        """같은 보호소의 사진은 같은 묶음에 넣어, 본 적 없는 보호소로 시험한다."""
        return np.array([int(source[:5]) % FOLDS == fold for source in self.sources])


@cache
def load_detector() -> face_models.CandidateDetector:
    """얼굴 후보를 찾는 모델. 프로세스마다 한 번만 읽는다."""
    return face_models.CandidateDetector(MODEL_DIR)


def crop(photo: Image.Image, face: Box) -> np.ndarray:
    """얼굴 후보를 저장할 넓이와 크기로 자른다."""
    return np.asarray(face_models.crop_face(photo, face, STORED_RATIO, STORED_SIDE))


def crop_animals(path: Path) -> list[Crop]:
    """보호소 사진에서 얼굴 검출 모델이 찾은 후보. 모두 사람이 아니다."""
    photo = decode_photo(path.read_bytes())
    return [(crop(photo, face), path.stem) for face in load_detector().find(photo)]


def crop_humans(numbered_portrait: tuple[int, dict]) -> list[Crop]:
    """얼굴 사진 한 장으로 만든, 보호소 사진을 흉내 낸 사람 얼굴."""
    number, image = numbered_portrait
    dice = random.Random(number)
    portrait = decode_photo(image["bytes"])
    faces = load_detector().find(portrait)
    return [
        (crop(*shrink(*disguise(portrait, faces[0], dice), dice)), f"{number:05d}")
        for _ in range(VARIANTS_PER_PORTRAIT if faces else 0)
    ]


def disguise(portrait: Image.Image, face: Box, dice: random.Random) -> FacePhoto:
    """마스크나 모자로 가리거나, 얼굴 위쪽이 사진 밖으로 잘린 모습으로 바꾼다."""
    photo = portrait.copy()
    for outline in dice.choice(DISGUISES):
        points = (np.multiply(outline, face[2:]) + face[:2]).ravel().tolist()
        ImageDraw.Draw(photo).polygon(points, fill=dice.choice(CLOTH_COLORS))
    if dice.random() > CUT_CHANCE:
        return photo, face
    top = int(max(0, face.top) + face.height * dice.uniform(0.1, 0.6))
    visible = face._replace(top=0, height=face.top + face.height - top)
    return photo.crop((0, top, *photo.size)), visible


def shrink(photo: Image.Image, face: Box, dice: random.Random) -> FacePhoto:
    """얼굴이 작게 찍히고 압축된 사진으로 바꾼다."""
    smallest, largest = np.log(FACE_SIZES)
    ratio = np.exp(dice.uniform(smallest, largest)) / max(face.width, face.height)
    size = tuple(max(8, round(side * ratio)) for side in photo.size)
    compressed = io.BytesIO()
    resized = photo.resize(size, Image.Resampling.BILINEAR)
    resized.save(compressed, "JPEG", quality=dice.randint(45, 92))
    return Image.open(compressed).convert("RGB"), Box(*(edge * ratio for edge in face))


def collect(make_crops: Callable[..., list[Crop]], originals: Iterable) -> Samples:
    """원본마다 make_crops 를 여러 프로세스에서 실행해 모은다."""
    with ProcessPoolExecutor() as executor:
        crops = chain.from_iterable(executor.map(make_crops, originals, chunksize=16))
        images, sources = zip(*crops, strict=True)
    return Samples(np.stack(images), np.array(sources))


def build_model() -> nn.Sequential:
    """ImageNet 으로 학습된 MobileNetV4 의 특징으로 사람인지 판정하는 모델."""
    pretrained = timm.create_model(BACKBONE, pretrained=True)
    features = (pretrained.conv_stem, pretrained.bn1, *pretrained.blocks)
    average = (nn.AdaptiveAvgPool2d(1), nn.Flatten(), nn.Dropout(0.2))
    return nn.Sequential(*features, *average, nn.Linear(BACKBONE_CHANNELS, 1))


def train(humans: Samples, animals: Samples) -> nn.Module:
    """헷갈린 동물 얼굴을 더 자주 보여 주며 학습한다."""
    model = build_model().to(memory_format=torch.channels_last)
    optimizer = torch.optim.AdamW(model.parameters(), weight_decay=0.02)
    schedule = torch.optim.lr_scheduler.OneCycleLR(
        optimizer, LEARNING_RATE, total_steps=ROUNDS * STEPS_PER_ROUND, pct_start=0.2
    )
    measure_loss = nn.BCEWithLogitsLoss(pos_weight=torch.tensor(HUMAN_LOSS_WEIGHT))
    chances = None
    for _ in range(ROUNDS):
        model.train()
        for images, labels in draw_batches(humans, animals, chances):
            optimizer.zero_grad()
            measure_loss(model(images), labels).backward()
            optimizer.step()
            schedule.step()
        weights = 1 + HARD_SAMPLE_WEIGHT * (score(model, animals.images) > HARD_SCORE)
        chances = weights / weights.sum()
    return model.eval()


def draw_batches(
    humans: Samples, animals: Samples, chances: np.ndarray | None
) -> Iterator[tuple[torch.Tensor, torch.Tensor]]:
    """사람과 동물이 반씩 섞인 묶음. chances 는 동물 사진마다 뽑힐 확률이다."""
    half = BATCH_SIZE // 2
    labels = torch.cat([torch.ones(half, 1), torch.zeros(half, 1)])
    for _ in range(STEPS_PER_ROUND):
        people = humans.images[np.random.choice(len(humans.images), half)]
        others = animals.images[np.random.choice(len(animals.images), half, p=chances)]
        batch = to_model_input(np.concatenate([people, others]))
        yield augment(torch.from_numpy(batch)), labels


def augment(images: torch.Tensor) -> torch.Tensor:
    """자르는 넓이와 위치, 기울기, 밝기와 색, 선명도를 바꾼다."""

    def between(low: float, high: float, channels: int = 1) -> torch.Tensor:
        return torch.empty(len(images), channels, 1, 1).uniform_(low, high)

    zoom, angle = between(1.3, 1.95) / STORED_RATIO, between(-0.3, 0.3)
    flip = torch.where(between(0, 1) < 0.5, -1.0, 1.0)
    cos, sin = torch.cos(angle) * zoom, torch.sin(angle) * zoom
    shift_x, shift_y = between(-0.09, 0.09), between(-0.09, 0.09)
    transform = torch.cat([cos * flip, -sin, shift_x, sin * flip, cos, shift_y], 1)
    size = [len(images), 3, CROP_SIDE, CROP_SIDE]
    grid = functional.affine_grid(transform.view(-1, 2, 3), size, align_corners=False)
    crops = functional.grid_sample(images, grid, align_corners=False)
    crops = (crops + 1) * between(0.65, 1.4) - 1 + between(-0.18, 0.18, channels=3)
    blurry = functional.interpolate(functional.avg_pool2d(crops, 4), scale_factor=4)
    return torch.where(between(0, 1) < 0.15, blurry, crops).clamp(-1, 1)


@torch.no_grad()
def score(model: nn.Module, images: np.ndarray) -> np.ndarray:
    """face_models.HumanClassifier 와 같은 방법으로 매긴 점수."""
    model.eval()
    scores = []
    for start in range(0, len(images), BATCH_SIZE):
        batch = torch.from_numpy(to_model_input(images[start : start + BATCH_SIZE]))
        views = []
        for ratio in CROP_RATIOS:
            edge = round(STORED_SIDE * (1 - ratio / STORED_RATIO) / 2)
            center = batch[:, :, edge:-edge, edge:-edge]
            view = functional.interpolate(center, CROP_SIDE, mode="bilinear")
            views += [model(view), model(view.flip(3))]
        scores.append(torch.stack(views).mean((0, 2)))
    return torch.cat(scores).numpy()


def cross_validate(humans: Samples, animals: Samples) -> None:
    """학습에 쓰지 않은 사람과 보호소로 시험해 문턱별 실수를 출력한다."""
    human_scores = np.empty(len(humans.images))
    animal_scores = np.empty(len(animals.images))
    for fold in range(FOLDS):
        unseen_humans, unseen_animals = humans.in_fold(fold), animals.in_fold(fold)
        model = train(humans.pick(~unseen_humans), animals.pick(~unseen_animals))
        human_scores[unseen_humans] = score(model, humans.images[unseen_humans])
        animal_scores[unseen_animals] = score(model, animals.images[unseen_animals])
    for threshold in range(8):
        missed = np.mean(human_scores <= threshold)
        blurred = len(set(animals.sources[animal_scores > threshold]))
        print(f"문턱 {threshold}: 놓친 사람 {missed:.1%}, 가린 동물 사진 {blurred}장")


def export(model: nn.Module, path: Path) -> None:
    """학습한 모델을 ONNX 파일로 저장한다."""
    example = torch.zeros(2 * len(CROP_RATIOS), 3, CROP_SIDE, CROP_SIDE)
    torch.onnx.export(model, example, path, dynamo=False)


def main() -> None:
    """명령줄 인수를 읽고 모델을 학습한다. 교차검증 결과를 출력한다."""
    parser = argparse.ArgumentParser(description="사람 얼굴 분류 모델 학습")
    parser.add_argument("humans", type=Path, help="FairFace parquet 파일")
    parser.add_argument("animals", type=Path, help="보호소 사진 폴더")
    paths = parser.parse_args()
    portraits = parquet.read_table(paths.humans, columns=["image"])["image"].to_pylist()
    humans = collect(crop_humans, enumerate(portraits))
    animals = collect(crop_animals, sorted(paths.animals.iterdir()))
    cross_validate(humans, animals)
    export(train(humans, animals), MODEL_DIR / face_models.CLASSIFIER_FILE)


if __name__ == "__main__":
    main()
