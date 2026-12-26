import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  centerOffset,
  countryPadding,
  isFitOutdated,
  pinsPadding,
  searchAreaPadding,
  zoomAnchor,
} from '../../site/static/js/map/visibleArea.js';

const CLOSED_SHEET = { sheetWidth: 0, sheetHeight: 0 };
/** 휴대폰에서 색상, 크기 칩의 아래쪽 끝 */
const CHIPS_BOTTOM = 118;
/** 핀이 가리키는 위치에서 사진의 위쪽 끝까지 */
const PIN_HEIGHT = 60;

/** 현황판 높이가 150px 이고 화면 아래에서 12px 떨어져 있는 휴대폰 */
const PHONE = {
  ...CLOSED_SHEET,
  width: 390,
  height: 780,
  panelTop: 618,
  panelRight: 378,
};
const LANDSCAPE_PHONE = {
  ...CLOSED_SHEET,
  width: 780,
  height: 360,
  panelTop: 200,
  panelRight: 364,
};
const DESKTOP = {
  ...CLOSED_SHEET,
  width: 1280,
  height: 800,
  panelTop: 630,
  panelRight: 396,
};

test('세로 화면에서는 위쪽 검색창과 아래쪽 현황판을 피한다', () => {
  assert.deepEqual(countryPadding(PHONE), {
    paddingTopLeft: [14, 150],
    paddingBottomRight: [14, 180],
  });
  assert.deepEqual(searchAreaPadding(PHONE), {
    paddingTopLeft: [22, 132],
    paddingBottomRight: [22, 166],
  });
});

test('낮은 화면에서는 위아래 여백을 화면 높이의 비율로 제한한다', () => {
  const lowPhone = { ...PHONE, height: 400, panelTop: 100 };
  assert.deepEqual(searchAreaPadding(lowPhone), {
    paddingTopLeft: [22, 400 * 0.22],
    paddingBottomRight: [22, 400 * 0.56],
  });
});

test('나뉜 핀은 사진까지 칩과 현황판 사이에 들어오게 한다', () => {
  const foldedPhone = { ...PHONE, panelTop: 698 };
  const screens = [PHONE, foldedPhone, LANDSCAPE_PHONE];
  screens.forEach((screen) => {
    const {
      paddingTopLeft: [, top],
    } = pinsPadding(screen);
    assert.ok(top - PIN_HEIGHT > CHIPS_BOTTOM, `${screen.height} ${top}`);
  });
  const bottomOf = (screen) => pinsPadding(screen).paddingBottomRight[1];
  assert.equal(bottomOf(PHONE), 170);
  assert.equal(bottomOf(foldedPhone), 90);
});

test('화면이 아주 낮아도 나뉜 핀을 놓을 자리를 남긴다', () => {
  const screens = [
    { ...PHONE, height: 200, panelTop: 60 },
    { ...LANDSCAPE_PHONE, height: 200, panelTop: 72 },
  ];
  screens.forEach((screen) => {
    const {
      paddingTopLeft: [, top],
      paddingBottomRight: [, bottom],
    } = pinsPadding(screen);
    assert.ok(top + bottom < screen.height);
  });
});

test('넓은 화면과 가로 휴대폰에서는 왼쪽 현황판을 피한다', () => {
  assert.deepEqual(searchAreaPadding(DESKTOP), {
    paddingTopLeft: [420, 40],
    paddingBottomRight: [60, 40],
  });
  assert.deepEqual(countryPadding(LANDSCAPE_PHONE), {
    paddingTopLeft: [376, 144],
    paddingBottomRight: [70, 16],
  });
});

test('실종 위치를 지정하기 전에는 보이는 영역의 가운데를 기준으로 확대한다', () => {
  assert.deepEqual(zoomAnchor(PHONE, null), { x: 195, y: 373 });
  assert.deepEqual(zoomAnchor(DESKTOP, null), { x: 820, y: 400 });
});

test('현황판을 접어도 가운데 근처의 실종 위치를 기준으로 확대한다', () => {
  const foldedPhone = { ...PHONE, height: 664, panelTop: 582 };
  const lostPoint = { x: 195, y: 256 };
  assert.equal(zoomAnchor(foldedPhone, lostPoint), lostPoint);
  assert.deepEqual(zoomAnchor(foldedPhone, { x: 195, y: 140 }), {
    x: 195,
    y: 355,
  });
  // 다른 곳을 가운데 두고 확대하는 중이다
  const dragged = { x: 85, y: 256 };
  assert.notEqual(zoomAnchor(foldedPhone, dragged), dragged);
});

test('공고 상세가 아래에 있으면 핀을 검색창과 공고 상세 사이에 둔다', () => {
  const screen = { ...PHONE, sheetWidth: 390, sheetHeight: 500 };
  const [x, y] = centerOffset(screen);
  const pinY = screen.height / 2 - y;
  assert.equal(x, 0);
  assert.ok(pinY > 64 && pinY < screen.height - screen.sheetHeight);
});

test('공고 상세가 옆에 있으면 핀을 남은 폭의 가운데에 둔다', () => {
  assert.deepEqual(centerOffset({ ...DESKTOP, sheetWidth: 390 }), [203, 0]);
  assert.deepEqual(
    centerOffset({ ...LANDSCAPE_PHONE, sheetWidth: 350 }),
    [183, -30],
  );
});

test('휴대폰을 돌리면 맞춘 자리가 어긋나고, 키보드와 주소창으로는 어긋나지 않는다', () => {
  const portrait = { x: 390, y: 664 };
  const isOutdatedAt = (now) =>
    isFitOutdated({ fitted: portrait, before: portrait, now });
  assert.equal(isOutdatedAt({ x: 844, y: 390 }), true);
  assert.equal(isOutdatedAt({ x: 390, y: 364 }), false);
  assert.equal(isOutdatedAt({ x: 390, y: 750 }), false);
});

test('키보드가 올라온 채 맞춘 자리는 키보드가 내려가면 어긋난다', () => {
  const withKeyboard = { x: 390, y: 364 };
  const halfClosed = { x: 390, y: 600 };
  const closed = { x: 390, y: 664 };
  assert.equal(
    isFitOutdated({ fitted: withKeyboard, before: halfClosed, now: closed }),
    true,
  );
  assert.equal(
    isFitOutdated({ fitted: closed, before: withKeyboard, now: closed }),
    false,
  );
});
