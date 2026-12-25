import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { DEADLINE_LEVEL } from '../../site/static/js/domain/protectedNotice.js';
import {
  createCatalog,
  createRecord,
  freezeToday,
} from './support/fixtures.js';

beforeEach(freezeToday);
afterEach(() => mock.timers.reset());

const createNotice = (overrides) =>
  createCatalog([createRecord(overrides)]).notices[0];

test('공고 종료까지 남은 기간에 따라 상태가 바뀐다', () => {
  const { ENDED, URGENT, NORMAL } = DEADLINE_LEVEL;
  const deadlineOf = (noticeEnd) => createNotice({ noticeEnd }).deadline();
  assert.deepEqual(deadlineOf('20261224'), {
    level: ENDED,
    label: '공고 종료',
  });
  assert.deepEqual(deadlineOf('20261225'), {
    level: URGENT,
    label: '오늘 종료',
  });
  assert.deepEqual(deadlineOf('20261227'), {
    level: URGENT,
    label: '2일 남음',
  });
  assert.deepEqual(deadlineOf('20261228'), { level: NORMAL, label: '' });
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
