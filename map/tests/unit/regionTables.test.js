/**
 * 시·도와 자치구의 이름을 적은 표가 배포하는 자료와 맞는지 확인한다.
 * 행정구역이 바뀐 뒤 한쪽만 고치면 그 지역에서 검색되지 않거나 관할 공고가 빠진다.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  GWANGJU_NAME,
  isGwangjuDistrict,
} from '../../site/static/js/domain/gwangju.js';
import { shortenRegion } from '../../site/static/js/domain/korean.js';
import {
  findProvincePrefix,
  GWANGJU_METROPOLIS,
  PROVINCE_NAMES,
} from '../../site/static/js/domain/placeAliases.js';

const readData = (path) =>
  JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));

const provinceOf = (name) => name.split(' ')[0];
const sortUnique = (names) => [...new Set(names)].sort();

const { districts } = readData('site/static/base/regions.json');
const provinces = sortUnique(districts.map(provinceOf));

/** 공고의 관할에 적히는 정식 이름. '서울특별시' */
const officialNames = sortUnique(
  readData('ref/districts.json').districts.map(([, , province]) => province),
);

test('검색창에서 인식하는 시·도는 자료의 시·도와 같다', () => {
  // 옛 광주광역시와 경기 광주시를 가리키는 이름이라 자료의 시·도에는 없다
  const ambiguousNames = ['광주', GWANGJU_METROPOLIS];
  const names = Object.keys(PROVINCE_NAMES).filter(
    (name) => !ambiguousNames.includes(name),
  );
  assert.deepEqual(names.sort(), provinces);
});

test('시·도의 정식 이름은 자료의 이름으로 줄고, 검색창에서도 같은 시·도로 읽는다', () => {
  assert.deepEqual(officialNames.map(shortenRegion).sort(), provinces);
  officialNames.forEach((name) =>
    assert.equal(findProvincePrefix(name).province, shortenRegion(name), name),
  );
});

test('옛 광주광역시의 자치구는 자료에서 같은 시·도에 속한 구와 같다', () => {
  const province = provinceOf(GWANGJU_NAME);
  const wards = districts.filter(
    (name) => provinceOf(name) === province && name.endsWith('구'),
  );
  assert.equal(wards.length, 5);
  assert.deepEqual(districts.filter(isGwangjuDistrict), wards);
});
