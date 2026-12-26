import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  describeNotice,
  describeStatus,
} from '../../site/static/js/ui/sheet/vanishedNoticeText.js';

const META = { firstDay: '20261125', lastDay: '20261225' };
const SAVED_NOTICE = {
  id: '1',
  noticeNo: '예시-1',
  breedLabel: '믹스견',
  foundDay: '20261222',
  shelter: { name: '예시 보호소', tel: '000-0000-0000' },
};

const statusOf = (savedNotice, lookup = {}) =>
  describeStatus(savedNotice, { isLoadFailed: false, meta: META, ...lookup });

test('보호가 끝난 공고면 처리 결과와 할 일을 알린다', () => {
  const statusAfter = (outcome) =>
    statusOf(SAVED_NOTICE, { closedNotice: { outcome } });
  assert.match(statusAfter('adopted'), /^입양됐어요\. .*보호소에 바로 문의/);
  assert.match(statusAfter('returned'), /^소유자에게 반환됐어요/);
  assert.match(statusAfter('donated'), /^단체 등에 기증됐어요/);
  assert.match(statusAfter('released'), /^발견 장소 인근에 방사됐어요/);
  assert.match(statusAfter('died'), /^안타깝게도 보호 중 사망한 것으로 등록/);
});

test('자료에 없으면 현재 상태를 모르는 이유를 알린다', () => {
  assert.equal(
    statusOf({ ...SAVED_NOTICE, foundDay: '20261124' }),
    '수집 기간(30일)이 지나 현재 상태를 알 수 없어요. 보호소에 확인하세요.',
  );
  assert.equal(
    statusOf(SAVED_NOTICE),
    '공고 목록에서 빠져 현재 상태를 알 수 없어요. 보호소에 확인하세요.',
  );
  assert.equal(
    statusOf(SAVED_NOTICE, { isLoadFailed: true }),
    '현재 상태를 불러오지 못했어요. 보호소에 확인하세요.',
  );
});

test('id 만 저장하던 때의 기록은 공식 사이트로 안내한다', () => {
  const guidance =
    '저장된 연락처가 없어요. 공식 사이트에서 현재 상태를 확인하세요.';
  assert.equal(statusOf({ id: '1' }), guidance);
  assert.equal(statusOf({ id: '1' }, { isLoadFailed: true }), guidance);
});

test('어떤 공고인지 발견일과 공고번호로 알린다', () => {
  assert.equal(describeNotice(SAVED_NOTICE), '12월 22일 발견 · 예시-1');
});
