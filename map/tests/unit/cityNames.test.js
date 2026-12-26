import assert from 'node:assert/strict';
import { test } from 'node:test';

import { listCities } from '../../site/static/js/map/cityNames.js';

const TOWN_KIND = 2;

/** 시·군·구마다 읍·면·동을 하나씩 둔다 */
const listCitiesOf = (districts, positions = []) => {
  const towns = districts.map((_, index) => {
    const [lng, lat] = positions[index] ?? [127, 37];
    return ['예시동', lng, lat, TOWN_KIND, index];
  });
  return listCities(towns, districts);
};

const namesOf = (districts) => listCitiesOf(districts).map(({ name }) => name);

test('구로 나뉜 시는 읍·면·동의 가운데에 한 번만 표시한다', () => {
  const cities = listCitiesOf(
    ['경기 수원시 장안구', '경기 수원시 권선구'],
    [
      [127, 37],
      [128, 38],
    ],
  );
  assert.deepEqual(cities, [
    { name: '수원시', lng: 127.5, lat: 37.5, isLarge: false },
  ]);
});

test('특별시와 광역시는 시·도 이름을, 나머지는 시·군 이름을 쓴다', () => {
  assert.deepEqual(namesOf(['서울 마포구', '경기 광주시', '경기 가평군']), [
    '서울',
    '광주시',
    '가평군',
  ]);
});

test('전남광주의 자치구는 광주로 묶고 군은 따로 표시한다', () => {
  const districts = ['전남광주 동구', '전남광주 광산구', '전남광주 담양군'];
  assert.deepEqual(namesOf(districts), ['광주', '담양군']);
});

test('이름이 같은 군은 시·도별로 나눈다', () => {
  assert.deepEqual(namesOf(['경남 고성군', '강원 고성군']), [
    '고성군',
    '고성군',
  ]);
});

test('읍·면·동이 20개 이상이면 큰 시로 본다', () => {
  const isLarge = (townCount) => {
    const towns = Array(townCount).fill(['예시동', 127, 37, TOWN_KIND, 0]);
    return listCities(towns, ['경기 광주시'])[0].isLarge;
  };
  assert.equal(isLarge(19), false);
  assert.equal(isLarge(20), true);
});
