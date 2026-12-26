import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PLACE_TYPE } from '../../site/static/js/domain/place.js';
import { composeMapMessage } from '../../site/static/js/ui/shareText.js';
import { createState, YEONNAM } from './support/fixtures.js';

const messageFor = (conditions) =>
  composeMapMessage(createState({ place: YEONNAM, ...conditions }));

test('실종 위치와 실종일, 동물 종류를 적어 함께 찾아 달라고 요청한다', () => {
  assert.equal(
    messageFor({ lostDay: '20261226', species: 'dog' }),
    '서울 마포구 연남동에서 12월 26일 실종된 강아지를 찾고 있어요. 주변 보호소 공고를 함께 확인해 주세요.',
  );
});

test('실종일을 이전으로만 지정했으면 그 날짜 이전에 실종됐다고 적는다', () => {
  assert.match(
    messageFor({ lostDay: '20261118', isLostEarlier: true, species: 'dog' }),
    /연남동에서 11월 18일 이전에 실종된 강아지를 찾고 있어요/,
  );
});

test('선택하지 않은 실종일은 빼고, 종류를 모르면 반려동물로 부른다', () => {
  assert.match(messageFor(), /연남동에서 실종된 반려동물을 찾고 있어요/);
  assert.match(
    messageFor({ species: 'other' }),
    /연남동에서 실종된 반려동물을 찾고 있어요/,
  );
});

test('지도에서 지정한 위치에는 시·군·구를 붙인다', () => {
  const point = { ...YEONNAM, name: '연남동 근처', type: PLACE_TYPE.POINT };
  assert.match(
    messageFor({ place: point }),
    /^서울 마포구 연남동 근처에서 실종된/,
  );
  assert.match(
    messageFor({ place: { ...point, district: '' } }),
    /^연남동 근처에서 실종된/,
  );
});

test('실종 위치를 지정하지 않았으면 지도를 소개한다', () => {
  assert.match(
    messageFor({ place: null }),
    /^전국 보호소의 공고를 .+ 지도예요/,
  );
});
