import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import {
  createCatalog,
  createRecord,
  freezeToday,
} from './support/fixtures.js';

beforeEach(freezeToday);
afterEach(() => mock.timers.reset());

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

test('공고 종료까지 남은 기간에 따라 상태가 바뀐다', () => {
  const deadlineOf = (noticeEnd) => createNotice({ noticeEnd }).deadline();
  assert.deepEqual(deadlineOf('20261224'), {
    level: 'ended',
    label: '공고 종료',
  });
  assert.deepEqual(deadlineOf('20261225'), {
    level: 'urgent',
    label: '오늘 종료',
  });
  assert.deepEqual(deadlineOf('20261227'), {
    level: 'urgent',
    label: '2일 남음',
  });
  assert.deepEqual(deadlineOf('20261228'), { level: 'normal', label: '' });
});

test('사진 주소는 공고 id 와 순번으로 정해진다', () => {
  const notice = createNotice({
    id: '123456789012345',
    photos: [
      [720, 540],
      [640, 480],
    ],
  });
  assert.equal(notice.faceUrl, 'face/123456789012345.webp');
  assert.deepEqual(notice.photoList[1], {
    url: 'photo/123456789012345-2.webp',
    width: 640,
    height: 480,
  });
});

test('가림 처리한 사진과 없는 사진은 핀에 표시하지 않는다', () => {
  assert.equal(createNotice().isPhotoHidden, false);
  assert.equal(createNotice({ hasGraphicPhoto: true }).isPhotoHidden, true);
  assert.equal(createNotice({ photos: [] }).isPhotoHidden, true);
});
