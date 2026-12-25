import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PLACE_TYPE } from '../../site/static/js/domain/place.js';
import { GWANGJU_METROPOLIS } from '../../site/static/js/domain/placeAliases.js';
import {
  NO_MATCH,
  PlaceEntry,
} from '../../site/static/js/domain/placeEntry.js';

const createEntry = (name, typeCode) =>
  new PlaceEntry([name, 127, 37.5, typeCode, 1, 10]);

const YEONNAM = createEntry('서울 마포구 연남동', 'e');

test('시·군·구의 줄인 이름과 역을 뺀 이름은 같은 이름으로 본다', () => {
  assert.equal(createEntry('경북 안동시', 'g').isNamed('안동'), true);
  assert.equal(createEntry('부산 부산진구 서면역', 's').isNamed('서면'), true);
  assert.equal(createEntry('경기 수원시 영통구', 'g').isNamed('영통'), false);
});

test('읍·면·동은 번호만 다르면 유사한 이름으로 본다', () => {
  ['광교1동', '상일제2동', '면목3·8동'].forEach((townName) => {
    const entry = createEntry(`서울 중랑구 ${townName}`, 'e');
    const name = `${townName.slice(0, 2)}동`;
    assert.equal(entry.isNamedSimilarly(name), true, townName);
    assert.equal(entry.isNamed(name), false, townName);
  });
  const area = createEntry('서울 중구 태평로1가', 'd');
  assert.equal(area.isNamedSimilarly('태평로가'), false);
});

test('한 글자는 이름의 첫 글자하고만 비교한다', () => {
  assert.equal(YEONNAM.isNamedPartly('연'), true);
  assert.equal(YEONNAM.scoreName('남'), NO_MATCH);
  assert.equal(YEONNAM.isNamedPartly('남동'), true);
});

test('붙여 쓴 주소는 단어의 첫 글자에서 시작해 마지막 단어를 두 글자 이상 적어야 한다', () => {
  ['서울마포구연남동', '마포구연남동', '마포구연남'].forEach((text) =>
    assert.notEqual(YEONNAM.scoreAddress(text), NO_MATCH, text),
  );
  ['서울마포구', '마포구연', '포구연남동', '마포구연남동1'].forEach((text) =>
    assert.equal(YEONNAM.scoreAddress(text), NO_MATCH, text),
  );
});

test('상위 지역은 앞부분만 적어도 된다', () => {
  assert.equal(YEONNAM.isWithin('서울'), true);
  assert.equal(YEONNAM.isWithin('마포'), true);
  assert.equal(YEONNAM.isWithin('연남'), false);
});

test("'광주'는 옛 광주광역시와 경기 광주시를 모두 가리킨다", () => {
  const metropolisTown = createEntry('전남광주 서구 상무1동', 'e');
  const gyeonggiTown = createEntry('경기 광주시 오포1동', 'e');
  const otherTown = createEntry('전남광주 순천시 조례동', 'e');
  ['광주', '광주시'].forEach((region) => {
    assert.equal(metropolisTown.isWithin(region), true, region);
    assert.equal(gyeonggiTown.isWithin(region), true, region);
    assert.equal(otherTown.isWithin(region), false, region);
  });
  assert.equal(metropolisTown.isWithin(GWANGJU_METROPOLIS), true);
  assert.equal(gyeonggiTown.isWithin(GWANGJU_METROPOLIS), false);
});

test('선택한 지명을 관할 시·군·구가 포함된 실종 위치로 바꾼다', () => {
  const name = '경기 성남시 분당구 정자역';
  const entry = new PlaceEntry([name, 127.108, 37.367, 's', 0, 5]);
  assert.deepEqual(entry.toPlace(), {
    name,
    lng: 127.108,
    lat: 37.367,
    type: PLACE_TYPE.STATION,
    district: '경기 성남시',
    radiusKm: 0,
  });
});
