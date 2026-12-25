import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  formatNumber,
  shortenRegion,
  withParticle,
} from '../../site/static/js/domain/korean.js';

test('받침 유무에 따라 조사를 고른다', () => {
  assert.equal(withParticle('동물', '이', '가'), '동물이');
  assert.equal(withParticle('강아지', '이', '가'), '강아지가');
});

test('시·도 이름만 줄이고 시·군·구는 그대로 둔다', () => {
  const cases = [
    ['경기도 고양시', '경기 고양시'],
    ['충청북도 청주시', '충북 청주시'],
    ['경상남도 창원시', '경남 창원시'],
    ['전북특별자치도 전주시', '전북 전주시'],
    ['전남광주통합특별시 해남군', '전남광주 해남군'],
    ['서울특별시 마포구', '서울 마포구'],
    ['세종특별자치시', '세종'],
  ];
  cases.forEach(([full, short]) => assert.equal(shortenRegion(full), short));
});

test('큰 수는 세 자리마다 쉼표를 넣는다', () => {
  assert.equal(formatNumber(3929), '3,929');
});
