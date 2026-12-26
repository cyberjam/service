import assert from 'node:assert/strict';
import { test } from 'node:test';

import { placeLabels } from '../../site/static/js/map/labelPlacement.js';
import {
  isShownAt,
  LABEL_STYLE,
} from '../../site/static/js/map/labelStyles.js';

const { PROVINCE, LARGE_CITY, CITY, DISTRICT, TOWN } = LABEL_STYLE;

const canCoverPins = (style, situation) =>
  style.canCoverPins({ hasPlace: false, isSheetOpen: false, ...situation });

test('시·군 이름은 읍·면·동 이름이 나오는 줌부터 표시하지 않는다', () => {
  [LARGE_CITY, CITY].forEach((style) => {
    assert.equal(isShownAt(TOWN.minZoom - 0.25, style), true);
    assert.equal(isShownAt(TOWN.minZoom, style), false);
  });
  assert.equal(isShownAt(8, LARGE_CITY), true);
  assert.equal(isShownAt(8, CITY), false);
});

test('실종 위치를 지정하기 전에는 시·도와 시·군 이름을 핀 위에도 적는다', () => {
  assert.equal(canCoverPins(PROVINCE), true);
  assert.equal(canCoverPins(CITY), true);
  assert.equal(DISTRICT.canCoverPins, undefined);
});

test('실종 위치를 지정한 뒤에는 시·도 이름만 핀 위에 적는다', () => {
  assert.equal(canCoverPins(PROVINCE, { hasPlace: true }), true);
  assert.equal(canCoverPins(CITY, { hasPlace: true }), false);
});

test('공고 상세가 열려 있으면 선택한 핀을 이름으로 가리지 않는다', () => {
  assert.equal(canCoverPins(PROVINCE, { isSheetOpen: true }), false);
  assert.equal(canCoverPins(CITY, { isSheetOpen: true }), false);
});

test('시·도 이름은 제자리가 없으면 핀의 사진과 가까운 위쪽에 놓는다', () => {
  const seoul = {
    name: '서울',
    x: 200,
    y: 200,
    width: 30,
    shifts: PROVINCE.shifts,
    canCoverPins: true,
  };
  const incheon = { ...seoul, name: '인천' };
  const pins = [{ x: 200, y: 215, isGroup: true }];
  const [first, second] = placeLabels([seoul, incheon], pins);
  assert.deepEqual([first.x, first.y], [200, 200]);
  assert.ok(second.y < 200);
});
