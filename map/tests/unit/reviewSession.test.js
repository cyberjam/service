import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  DIRECTION,
  ReviewSession,
} from '../../site/static/js/domain/reviewSession.js';
import { VERDICT } from '../../site/static/js/domain/verdict.js';

const { PREVIOUS, NEXT } = DIRECTION;
const { REJECTED, HELD, CANDIDATE } = VERDICT;

/** 앱을 대신해 응답을 보관한다. verdicts 에 '2': HELD 처럼 순번별 응답을 넣어 시작한다 */
class Review {
  constructor(total, verdicts = {}, options = {}) {
    this.verdicts = { ...verdicts };
    const notices = Array.from({ length: total }, (_, id) => ({ id }));
    this.session = new ReviewSession(notices, {
      title: '거리순',
      verdictOf: ({ id }) => this.verdicts[id],
      ...options,
    });
  }

  /** 응답을 기록하고 다음 공고로 넘어갔는지 돌려준다 */
  answer(verdict) {
    const { id } = this.session.current;
    this.session.recordAnswer(this.verdicts[id]);
    this.verdicts[id] = verdict;
    return this.session.advance();
  }
}

test('목록의 첫 공고부터 확인한다', () => {
  const { session } = new Review(3);
  assert.equal(session.title, '거리순');
  assert.equal(session.index, 0);
  assert.equal(session.total, 3);
  assert.equal(session.current.id, 0);
  assert.equal(session.canUndo, false);
});

test('이어서 볼 때도 앞쪽의 공고로 돌아갈 수 있다', () => {
  const { session } = new Review(5, {}, { startIndex: 3 });
  assert.equal(session.index, 3);
  assert.equal(session.step(PREVIOUS), 2);
  assert.equal(session.step(NEXT), 4);
});

test('맨 앞의 신규 공고를 보는 동안만 신규로 알린다', () => {
  const { session } = new Review(4, {}, { newCount: 2 });
  const isShowingNewAt = (index) => {
    session.moveTo(index);
    return session.isShowingNew;
  };
  assert.deepEqual([0, 1, 2].map(isShowingNewAt), [true, true, false]);
});

test('제외한 공고의 목록에서는 제외한 공고를 건너뛰지 않는다', () => {
  const rejected = { 0: REJECTED, 1: REJECTED, 2: REJECTED };
  const { session } = new Review(3, rejected, { isRejectedList: true });
  assert.equal(session.step(NEXT), 1);
  assert.equal(session.neighbors.length, 3);
});

test('응답 없이 넘길 때 제외한 공고를 건너뛴다', () => {
  const { session } = new Review(5, { 1: REJECTED, 2: HELD, 3: REJECTED });
  assert.equal(session.step(NEXT), 2);
  session.moveTo(2);
  assert.equal(session.step(NEXT), 4);
  assert.equal(session.step(PREVIOUS), 0);
});

test('더 넘길 공고가 없으면 null 이다', () => {
  const { session } = new Review(3, { 0: REJECTED, 2: REJECTED });
  session.moveTo(1);
  assert.equal(session.step(PREVIOUS), null);
  assert.equal(session.step(NEXT), null);
});

test('다음 순번을 조회해도 현재 공고는 그대로다', () => {
  const { session } = new Review(3);
  session.step(NEXT);
  assert.equal(session.index, 0);
});

test('응답하면 다음 공고로 넘어가고 제외한 공고는 다시 보여 주지 않는다', () => {
  const review = new Review(4, { 1: REJECTED });
  assert.equal(review.answer(REJECTED), true);
  assert.equal(review.session.index, 2);
  assert.equal(review.answer(HELD), true);
  assert.equal(review.session.index, 3);
});

test('이미 응답한 공고도 제외하지 않았으면 차례대로 보여 준다', () => {
  const { session } = new Review(3, {
    0: CANDIDATE,
    1: CANDIDATE,
    2: CANDIDATE,
  });
  assert.equal(session.advance(), true);
  assert.equal(session.index, 1);
});

test('끝까지 갔으면 응답하지 않고 넘긴 공고로 돌아간다', () => {
  const review = new Review(4, { 0: HELD });
  review.session.moveTo(3);
  assert.equal(review.answer(REJECTED), true);
  assert.equal(review.session.index, 1);
});

test('답하지 않은 공고로 돌아온 뒤에는 이미 답한 공고를 다시 보여 주지 않는다', () => {
  const review = new Review(4, { 2: HELD }, { startIndex: 3 });
  const visited = [];
  while (review.answer(HELD)) visited.push(review.session.index);
  assert.deepEqual(visited, [0, 1]);
});

test('이동하기 전에 다음에 볼 공고를 알려 준다', () => {
  const upcomingAt = (startIndex, verdicts) =>
    new Review(3, verdicts, { startIndex }).session.upcoming?.id;
  assert.equal(upcomingAt(0, { 1: CANDIDATE }), 1);
  assert.equal(upcomingAt(2, { 0: HELD, 2: CANDIDATE }), 1);
  assert.equal(upcomingAt(2, { 0: HELD, 1: CANDIDATE }), undefined);
});

test('모두 응답했으면 이동하지 않는다', () => {
  const review = new Review(2);
  assert.equal(review.answer(REJECTED), true);
  assert.equal(review.answer(HELD), false);
  assert.equal(review.session.index, 1);
});

test('되돌리면 응답한 순서의 역순으로 이전 응답을 알려 준다', () => {
  const review = new Review(3, { 1: HELD });
  review.answer(REJECTED);
  review.answer(CANDIDATE);

  const last = review.session.undo();
  assert.equal(last.notice.id, 1);
  assert.equal(last.previousVerdict, HELD);
  assert.equal(review.session.index, 1);

  const first = review.session.undo();
  assert.equal(first.notice.id, 0);
  assert.equal(first.previousVerdict, undefined);
  assert.equal(review.session.canUndo, false);
});

test('목록을 다 본 뒤에도 마지막 응답을 되돌릴 수 있다', () => {
  const review = new Review(1);
  assert.equal(review.answer(REJECTED), false);
  assert.equal(review.session.canUndo, true);
  assert.equal(review.session.undo().notice.id, 0);
});

test('썸네일은 제외한 공고를 빼고 순번과 응답을 함께 알려 준다', () => {
  const { session } = new Review(4, { 1: REJECTED, 2: HELD });
  session.moveTo(2);
  assert.deepEqual(session.neighbors, [
    { notice: { id: 0 }, index: 0, isCurrent: false, verdict: undefined },
    { notice: { id: 2 }, index: 2, isCurrent: true, verdict: HELD },
    { notice: { id: 3 }, index: 3, isCurrent: false, verdict: undefined },
  ]);
});

test('썸네일은 현재 공고의 앞뒤 20건까지만 만든다', () => {
  const { session } = new Review(100);
  assert.equal(session.neighbors.length, 21);
  session.moveTo(50);
  const indexes = session.neighbors.map(({ index }) => index);
  assert.equal(indexes.length, 41);
  assert.equal(indexes[0], 30);
  assert.equal(indexes.at(-1), 70);
});

test('답하지 않은 공고의 수를 센다', () => {
  const { session } = new Review(4, { 0: REJECTED, 2: HELD });
  assert.equal(session.unansweredCount, 2);
});
