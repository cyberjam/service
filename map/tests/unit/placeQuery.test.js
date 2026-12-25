import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  normalizeText,
  parsePlaceQuery,
} from '../../site/static/js/domain/placeQuery.js';

const assertWords = (wordsByText) =>
  Object.entries(wordsByText).forEach(([text, words]) =>
    assert.deepEqual(parsePlaceQuery(text).words, words, text),
  );

const assertStandardWords = (wordsByText) =>
  Object.entries(wordsByText).forEach(([text, words]) =>
    assert.deepEqual(parsePlaceQuery(text).standardWords, words, text),
  );

test('공백, 조합이 끝나지 않은 마지막 글자, 대소문자 차이를 제거한다', () => {
  assert.equal(normalizeText(' 연 남ㄷ'), '연남');
  assert.equal(normalizeText('ㅇㄴㄷ'), '');
  assert.equal(normalizeText('KTX'), 'ktx');
});

test('문장 부호와 상세 주소는 제외한다', () => {
  assertWords({
    '서울, 마포구. 연남동': ['서울', '마포구', '연남동'],
    '연남동239-20번지': ['연남동'],
    '연남동 239-20 101동 3층': ['연남동'],
    '연남동 산12-3번지': ['연남동'],
    '강남역 3번 출구 앞': ['강남역'],
    '강남역 9번출구 근처': ['강남역'],
  });
});

test('상세 주소로 쓰는 단어도 하나만 입력하면 지명으로 본다', () => {
  assertWords({ 사거리: ['사거리'], 산: ['산'] });
});

test('도로명은 제외하고 그 앞의 지명이나 괄호 안의 동을 사용한다', () => {
  assertWords({
    '역삼동 테헤란로 152': ['역삼동'],
    '서울 강남구 테헤란로152': ['서울', '강남구'],
    '테헤란로 152 (역삼동, 타워)': ['역삼동'],
    '테헤란로 152 (타워, 역삼동': ['역삼동'],
    '중앙로 80': ['중앙로'],
    중앙로80: ['중앙로'],
    '강남구 충장로': ['강남구', '충장로'],
  });
});

test('동을 알 수 없는 도로명 주소인지 구분한다', () => {
  const isRoadAddress = (text) => parsePlaceQuery(text).isRoadAddress;
  assert.equal(isRoadAddress('서울 강남구 테헤란로 152'), true);
  assert.equal(isRoadAddress('서울 강남구 테헤란로 152 (역삼동)'), false);
  assert.equal(isRoadAddress('중앙로'), false);
});

test('첫 단어에서 시·도를 분리해 표준 이름으로 바꾼다', () => {
  assertStandardWords({
    '서울특별시 마포구': ['서울', '마포구'],
    서울시마포구: ['서울', '마포구'],
    전라남도순천시: ['전남광주', '순천시'],
  });
});

test('시·도 이름으로 시작하는 역과 도로는 분리하지 않는다', () => {
  assertStandardWords({ 서울역: ['서울역'], 경기대로: ['경기대로'] });
});
