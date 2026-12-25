import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createCatalog, createRecord } from './support/fixtures.js';

const createNotice = (overrides) =>
  createCatalog([createRecord(overrides)]).notices[0];

test('품종 미상이면 동물 종류로 표시한다', () => {
  const notice = createNotice({ species: 'cat', breed: '기타' });
  assert.equal(notice.breedLabel, '고양이 (품종 미상)');
  assert.equal(notice.hasVagueBreed, true);
});

test('한 줄 요약에는 공고에 있는 값만 적는다', () => {
  const full = { breed: '푸들', color: '갈색', sex: 'female', weightKg: 4.5 };
  assert.equal(createNotice(full).summary, '푸들 · 갈색 · 암컷 · 4.5kg');
  const partial = { ...full, color: '', weightKg: null };
  assert.equal(createNotice(partial).summary, '푸들 · 암컷');
});

test('표기가 다른 같은 계열의 품종을 묶는다', () => {
  assert.equal(createNotice({ breed: '토이 푸들' }).breedFamily, '푸들');
  assert.equal(createNotice({ breed: '진도믹스' }).breedFamily, '진도견');
  assert.equal(createNotice({ breed: '말티즈' }).breedFamily, '말티즈');
});

test('위치 오차에 따라 주소 수준, 동네 수준, 지역 중심을 구분한다', () => {
  const accuracyOf = (errorKm) => {
    const { hasExactLocation, hasVagueLocation } = createNotice({ errorKm });
    return [hasExactLocation, hasVagueLocation];
  };
  assert.deepEqual(accuracyOf(0.6), [true, false]);
  assert.deepEqual(accuracyOf(0.7), [false, false]);
  assert.deepEqual(accuracyOf(2.5), [false, false]);
  assert.deepEqual(accuracyOf(2.6), [false, true]);
});
