import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  isKnownAddress,
  rememberAddress,
  withOwnAddress,
} from '../../site/static/js/state/knownAddresses.js';
import { toShareHash } from '../../site/static/js/state/shareLink.js';
import { createState, YEONNAM } from './support/fixtures.js';

const stateAt = (preferredRadiusKm, overrides) =>
  createState({ place: YEONNAM, preferredRadiusKm, ...overrides });

test('이 기기에서 쓴 주소와 새로 받은 링크를 구별한다', () => {
  const state = withOwnAddress(stateAt(5));
  assert.equal(isKnownAddress(state, toShareHash(stateAt(5))), true);
  assert.equal(isKnownAddress(state, toShareHash(stateAt(10))), false);
});

test('우리 아이 후보가 다른 주소는 새로 받은 링크다', () => {
  const state = withOwnAddress(stateAt(5));
  const shared = stateAt(5, { verdicts: { 123: 'candidate' } });
  assert.equal(isKnownAddress(state, toShareHash(shared)), false);
});

test('메신저가 한글의 표기를 바꾼 주소도 알아본다', () => {
  const state = withOwnAddress(stateAt(5));
  const hash = toShareHash(state);
  const decoded = decodeURIComponent(hash.replaceAll('+', '%20'));
  assert.notEqual(decoded, hash);
  assert.equal(isKnownAddress(state, decoded), true);
});

test('찾아본 위치를 주소에서 읽을 수 없게 숫자로만 저장한다', () => {
  const { knownAddresses } = withOwnAddress(stateAt(5));
  assert.equal(knownAddresses.length, 1);
  assert.ok(Number.isInteger(knownAddresses[0]));
  assert.deepEqual(withOwnAddress(createState()).knownAddresses, []);
});

test('같은 주소는 한 번만 저장하고 오래된 주소부터 지운다', () => {
  const remember = (state, hash) => ({
    ...state,
    ...rememberAddress(state, hash),
  });
  const twice = remember(remember(createState(), '#a=1'), '#a=1');
  assert.equal(twice.knownAddresses.length, 1);

  const hashes = Array.from({ length: 120 }, (_, index) => `#a=${index}`);
  const many = hashes.reduce(remember, createState());
  assert.equal(many.knownAddresses.length, 100);
  assert.equal(isKnownAddress(many, '#a=19'), false);
  assert.equal(isKnownAddress(many, '#a=20'), true);
});
