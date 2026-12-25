/** 지명을 서로, 그리고 핀과 겹치지 않게 놓을 자리를 정한다. 단위는 CSS 픽셀이다 */

/** 역 이름은 점에서 이만큼 오른쪽에 표시한다 */
export const DOT_TEXT_OFFSET = 8;
/** 점의 중심에서 테두리까지 */
const DOT_EXTENT = 5;

const LABEL_HALF_HEIGHT = 9;
const LABEL_GAP = { x: 5, y: 2 };

/** 핀 꼬리 끝에서 사진과 꼬리가 차지하는 범위 */
const PIN_EXTENT = { side: 24, above: 60, below: 1 };

/** 구 경계에 걸친 역처럼 자료에 여러 번 나오는 이름은 이 거리 안에서 한 번만 표시한다 */
const REPEAT_DISTANCE = 260;

const createPinBox = ({ x, y }) => ({
  left: x - PIN_EXTENT.side,
  right: x + PIN_EXTENT.side,
  top: y - PIN_EXTENT.above,
  bottom: y + PIN_EXTENT.below,
});

/** 점이 있는 이름은 점 오른쪽에, 나머지는 위치 가운데에 놓인다 */
const createLabelBox = ({ x, y, width, hasDot }) => ({
  left: hasDot ? x - DOT_EXTENT : x - width / 2,
  right: hasDot ? x + DOT_TEXT_OFFSET + width : x + width / 2,
  top: y - LABEL_HALF_HEIGHT,
  bottom: y + LABEL_HALF_HEIGHT,
});

const overlaps = (box, other) =>
  box.left < other.right + LABEL_GAP.x &&
  box.right > other.left - LABEL_GAP.x &&
  box.top < other.bottom + LABEL_GAP.y &&
  box.bottom > other.top - LABEL_GAP.y;

const isFree = (label, occupiedBoxes) => {
  const labelBox = createLabelBox(label);
  return !occupiedBoxes.some((box) => overlaps(labelBox, box));
};

const isRepeated = (label, previous) =>
  previous !== undefined &&
  Math.hypot(previous.x - label.x, previous.y - label.y) < REPEAT_DISTANCE;

/** 겹치지 않는 곳으로 옮긴 이름. 옮겨도 겹치면 undefined */
const moveToFreeSpot = (label, occupiedBoxes) =>
  label.shifts
    .map((shift) => ({ ...label, y: label.y + shift }))
    .find((shifted) => isFree(shifted, occupiedBoxes));

/**
 * @typedef {object} Label
 * @property {string} name
 * @property {number} x
 * @property {number} y
 * @property {number} width      글자의 폭
 * @property {boolean} [hasDot]  위치에 점을 찍고 이름을 오른쪽에 표시하는지
 * @property {number[]} shifts   겹칠 때 위아래로 옮겨 볼 거리
 */

/**
 * 앞에 있는 이름부터 자리를 차지하고, 자리가 없는 이름은 뺀다.
 * @param {Label[]} labels
 * @param {{ x: number, y: number }[]} pins  핀 꼬리 끝의 위치
 * @returns {Label[]} 자리를 옮긴 이름은 y 가 바뀐다
 */
export const placeLabels = (labels, pins) => {
  const placedLabels = [];
  const occupiedBoxes = pins.map(createPinBox);
  const lastPlacedByName = new Map();
  labels.forEach((label) => {
    if (isRepeated(label, lastPlacedByName.get(label.name))) return;
    const placedLabel = moveToFreeSpot(label, occupiedBoxes);
    if (!placedLabel) return;
    placedLabels.push(placedLabel);
    occupiedBoxes.push(createLabelBox(placedLabel));
    lastPlacedByName.set(label.name, placedLabel);
  });
  return placedLabels;
};
