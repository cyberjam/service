import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  describeArea,
  describePlace,
  PLACE_TYPE,
  shortPlaceName,
} from '../../site/static/js/domain/place.js';

const place = (name, type) => ({ name, type });

test('검색한 지명은 마지막 단어로, 직접 지정한 위치는 그대로 부른다', () => {
  assert.equal(
    shortPlaceName(place('서울 마포구 연남동', PLACE_TYPE.TOWN)),
    '연남동',
  );
  assert.equal(
    shortPlaceName(place('연남동 근처', PLACE_TYPE.POINT)),
    '연남동 근처',
  );
});

test('검색창에는 동 이름을 앞에, 상위 지역은 두 단계까지 괄호에 적는다', () => {
  const { TOWN, DISTRICT, POINT } = PLACE_TYPE;
  const textOf = (name, type) => describePlace(place(name, type));
  assert.equal(
    textOf('경기 수원시 장안구 정자동', TOWN),
    '정자동 (수원시 장안구)',
  );
  assert.equal(textOf('서울 마포구 연남동', TOWN), '연남동 (서울 마포구)');
  assert.equal(textOf('서울 마포구', DISTRICT), '마포구 (서울)');
  assert.equal(textOf('서울', DISTRICT), '서울');
  assert.equal(textOf('연남동 근처', POINT), '연남동 근처');
});

test('검색 범위 이름은 지명의 종류와 반경에 따라 달라진다', () => {
  const { TOWN, DISTRICT } = PLACE_TYPE;
  assert.equal(
    describeArea(place('서울 마포구 연남동', TOWN), 10),
    '연남동 반경 10km',
  );
  assert.equal(
    describeArea(place('경기 고양시 덕양구', DISTRICT), 10),
    '고양시 및 반경 10km',
  );
  assert.equal(describeArea(place('세종', DISTRICT), 5), '세종 전체');
  assert.equal(describeArea(place('세종', DISTRICT), 10), '세종 및 반경 10km');
});
