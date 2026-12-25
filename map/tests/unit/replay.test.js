import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

const LAST_DAY = '20261225';
const FIRST_PLAYBACK_DAY = '20261212';
const DAY_INTERVAL_MS = 1250;
/** 남은 타이머가 있다면 모두 실행될 만큼 긴 시간 */
const LONG_ENOUGH_MS = 10000;

const reducedMotion = { matches: false };
globalThis.window = { matchMedia: () => reducedMotion };
const { Replay } = await import('../../site/static/js/ui/replay.js');

beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }));
afterEach(() => {
  mock.timers.reset();
  reducedMotion.matches = false;
});

/** 같은 날 올라온 가상 공고 */
const noticesOn = (noticeStart, count) =>
  Array.from({ length: count }, (_, index) => ({
    id: `${noticeStart}-${index}`,
    noticeStart,
  }));

const createApp = (notices, { place = null, isInView = () => true } = {}) => ({
  state: { place },
  catalog: {
    meta: { lastDay: LAST_DAY },
    countOnDay: (day) =>
      notices.filter(({ noticeStart }) => noticeStart === day).length,
  },
  finder: { listed: () => notices },
  mapView: { contains: isInView },
  pins: { showBubble: mock.fn() },
  renderPins: mock.fn(),
  statusPanel: { render: mock.fn() },
});

const createReplay = (notices, options) => {
  const app = createApp(notices, options);
  return { app, replay: new Replay(app) };
};

const visibleAmong = (replay, notices) =>
  notices.filter((notice) => replay.isVisible(notice));

const bubbledNotices = ({ pins }) =>
  pins.showBubble.mock.calls.map(({ arguments: [notice] }) => notice);

const lastPinAnimation = ({ renderPins }) =>
  renderPins.mock.calls.at(-1).arguments[0];

const repeat = (value, times) => Array(times).fill(value);

/** 인트로를 끝까지 보며 단계마다 함께 보여 준 공고 수와 걸린 시간을 모은다 */
const watchIntro = ({ app, replay }) => {
  const shownCounts = [];
  app.renderPins.mock.mockImplementation(() =>
    shownCounts.push(replay.introCount),
  );
  replay.startIntro();
  let elapsedMs = 0;
  while (replay.mode === 'intro') {
    mock.timers.tick(10);
    elapsedMs += 10;
  }
  // 첫 값은 시작 화면, 마지막 값은 끝난 뒤의 전체 화면이다
  const stepSizes = shownCounts
    .slice(1, -1)
    .map((count, index) => count - shownCounts[index]);
  return { stepSizes, elapsedMs };
};

/** 콜백이 새로 예약한 가짜 타이머는 다음 tick 에서 실행되므로 하루씩 나눠 보낸다 */
const passDays = (count) =>
  Array.from({ length: count }).forEach(() =>
    mock.timers.tick(DAY_INTERVAL_MS),
  );

// ── 신규 공고의 기준일 ──

test('공고가 10건 이상인 가장 최근 날을 신규 공고의 기준으로 삼는다', () => {
  const { replay } = createReplay([
    ...noticesOn('20261222', 30),
    ...noticesOn('20261224', 10),
    ...noticesOn(LAST_DAY, 9),
  ]);
  assert.equal(replay.featuredDay, '20261224');
});

test('10건 이상인 날이 없으면 마지막 수집일을 기준으로 삼는다', () => {
  const { replay } = createReplay(noticesOn('20261224', 3));
  assert.equal(replay.featuredDay, LAST_DAY);
});

// ── 인트로 ──

test('기준일의 공고를 감췄다가 하나씩 보여 준다', () => {
  const older = noticesOn('20261220', 2);
  const added = noticesOn(LAST_DAY, 12);
  const { app, replay } = createReplay([...older, ...added]);

  replay.startIntro();
  assert.equal(replay.mode, 'intro');
  assert.equal(replay.introCount, 0);
  assert.equal(replay.introNotice, null);
  assert.deepEqual(visibleAmong(replay, [...older, ...added]), older);
  assert.deepEqual(lastPinAnimation(app), { pop: false });

  mock.timers.tick(650);
  assert.equal(replay.introCount, 1);
  assert.equal(replay.introNotice, added[0]);
  assert.deepEqual(visibleAmong(replay, added), [added[0]]);
  assert.deepEqual(bubbledNotices(app), [added[0]]);
  assert.deepEqual(lastPinAnimation(app), { bump: true });
});

test('인트로는 처음과 마지막을 천천히 보여 주고, 다 보여 주면 끝난다', () => {
  const added = noticesOn(LAST_DAY, 12);
  const { app, replay } = createReplay(added);
  const intervals = [650, 240, 240, 240, 240, 240, 50, 50, 150, 150, 150, 150];

  replay.startIntro();
  intervals.forEach((interval, index) => {
    mock.timers.tick(interval - 1);
    assert.equal(replay.introCount, index);
    mock.timers.tick(1);
    assert.equal(replay.introCount, index + 1);
  });
  assert.deepEqual(bubbledNotices(app), added);

  mock.timers.tick(899);
  assert.equal(replay.mode, 'intro');
  mock.timers.tick(1);
  assert.equal(replay.mode, 'idle');
});

test('공고가 159건 이하인 날은 모두 한 건씩 보여 준다', () => {
  const { stepSizes } = watchIntro(createReplay(noticesOn(LAST_DAY, 159)));
  assert.deepEqual(stepSizes, repeat(1, 159));
});

test('공고가 더 많은 날은 처음 5건과 마지막 4건만 한 건씩 보여 준다', () => {
  const { stepSizes } = watchIntro(createReplay(noticesOn(LAST_DAY, 298)));
  const middle = [...repeat(2, 144), 1];
  assert.deepEqual(stepSizes, [...repeat(1, 5), ...middle, ...repeat(1, 4)]);
});

test('공고가 아무리 많아도 159단계와 11초 안에 모두 보여 준다', () => {
  [160, 309, 1000].forEach((count) => {
    const added = noticesOn(LAST_DAY, count);
    const { app, replay } = createReplay(added);
    const { stepSizes, elapsedMs } = watchIntro({ app, replay });
    assert.ok(stepSizes.length <= 159, `${count}건 ${stepSizes.length}단계`);
    assert.ok(elapsedMs <= 11000, `${count}건 ${elapsedMs}ms`);
    assert.deepEqual(bubbledNotices(app), added);
  });
});

test('실종 위치가 있거나 줄임 동작 설정이면 인트로를 보여 주지 않는다', () => {
  const notices = noticesOn(LAST_DAY, 12);
  const searching = createReplay(notices, { place: { name: '연남동' } });
  searching.replay.startIntro();
  assert.equal(searching.replay.mode, 'idle');

  reducedMotion.matches = true;
  const reduced = createReplay(notices);
  reduced.replay.startIntro();
  assert.equal(reduced.replay.mode, 'idle');
  assert.deepEqual(visibleAmong(reduced.replay, notices), notices);
});

test('보여 줄 신규 공고가 없으면 인트로를 시작하지 않는다', () => {
  const { replay } = createReplay(noticesOn('20261220', 3));
  replay.startIntro();
  assert.equal(replay.mode, 'idle');
});

test('인트로를 멈추면 남은 공고를 바로 모두 보여 준다', () => {
  const added = noticesOn(LAST_DAY, 12);
  const { app, replay } = createReplay(added);
  replay.startIntro();
  mock.timers.tick(650);

  replay.pause();
  assert.equal(replay.mode, 'idle');
  assert.deepEqual(visibleAmong(replay, added), added);
  assert.deepEqual(lastPinAnimation(app), { pop: false });

  mock.timers.tick(LONG_ENOUGH_MS);
  assert.equal(bubbledNotices(app).length, 1);
});

// ── 2주 재생 ──

test('마지막 수집일까지 2주를 하루씩 재생하고 전체 보기로 돌아간다', () => {
  const [first] = noticesOn(FIRST_PLAYBACK_DAY, 1);
  const [last] = noticesOn(LAST_DAY, 1);
  const { replay } = createReplay([first, last]);
  assert.equal(replay.days.length, 14);

  replay.togglePlayback();
  assert.equal(replay.mode, 'playback');
  assert.equal(replay.isPlaying, true);
  assert.equal(replay.currentDay, FIRST_PLAYBACK_DAY);
  assert.deepEqual(visibleAmong(replay, [first, last]), [first]);

  passDays(13);
  assert.equal(replay.currentDay, LAST_DAY);
  assert.deepEqual(visibleAmong(replay, [first, last]), [first, last]);

  mock.timers.tick(1799);
  assert.equal(replay.mode, 'playback');
  mock.timers.tick(1);
  assert.equal(replay.mode, 'idle');
  assert.equal(replay.isPlaying, false);
});

test('재생과 일시정지가 바뀔 때마다 현황판을 바뀐 상태로 그린다', () => {
  const { app, replay } = createReplay([]);
  const drawnStates = [];
  app.statusPanel.render.mock.mockImplementation(() =>
    drawnStates.push(replay.isPlaying),
  );
  replay.togglePlayback();
  replay.togglePlayback();
  assert.deepEqual(drawnStates, [true, false]);
});

test('일시정지한 재생은 다음 날부터 이어진다', () => {
  const { replay } = createReplay([]);
  replay.togglePlayback();
  passDays(2);

  replay.togglePlayback();
  assert.equal(replay.isPlaying, false);
  assert.equal(replay.mode, 'playback');
  mock.timers.tick(LONG_ENOUGH_MS);
  assert.equal(replay.dayIndex, 2);

  replay.togglePlayback();
  assert.equal(replay.isPlaying, true);
  assert.equal(replay.dayIndex, 3);
});

test('마지막 날에서 멈춘 재생은 처음부터 다시 시작한다', () => {
  const { replay } = createReplay([]);
  replay.seek(13);
  assert.equal(replay.isPlaying, false);
  replay.togglePlayback();
  assert.equal(replay.dayIndex, 0);
});

test('인트로 중에 재생을 누르면 인트로를 끝내고 재생한다', () => {
  const { app, replay } = createReplay(noticesOn(LAST_DAY, 12));
  replay.startIntro();
  replay.togglePlayback();
  assert.equal(replay.mode, 'playback');
  assert.equal(replay.introCount, 0);
  mock.timers.tick(650);
  assert.deepEqual(bubbledNotices(app), []);
});

test('날짜를 고르면 그날에서 멈추고, 앞으로 옮길 때만 그날 공고를 강조한다', () => {
  const [notice] = noticesOn('20261215', 1);
  const { app, replay } = createReplay([notice]);
  replay.togglePlayback();

  replay.seek(3);
  assert.equal(replay.currentDay, '20261215');
  assert.equal(replay.isPlaying, false);
  assert.deepEqual(bubbledNotices(app), [notice]);

  replay.seek(4);
  replay.seek(3);
  assert.deepEqual(bubbledNotices(app), [notice]);
  mock.timers.tick(LONG_ENOUGH_MS);
  assert.equal(replay.dayIndex, 3);
});

test('화면에 보이는 공고만, 하루에 16건까지 시차를 두고 강조한다', () => {
  const notices = noticesOn(FIRST_PLAYBACK_DAY, 20);
  const isInView = ({ id }) => id !== notices[0].id;
  const { app, replay } = createReplay(notices, { isInView });
  replay.togglePlayback();
  assert.deepEqual(bubbledNotices(app), notices.slice(1, 17));
  const delays = app.pins.showBubble.mock.calls.map(
    ({ arguments: [, delayMs] }) => delayMs,
  );
  assert.deepEqual(delays.slice(0, 3), [0, 55, 110]);
});

test('끝낼 것이 없으면 화면을 다시 그리지 않는다', () => {
  const { app, replay } = createReplay([]);
  replay.pause();
  replay.end();
  assert.equal(app.renderPins.mock.callCount(), 0);
  assert.equal(app.statusPanel.render.mock.callCount(), 0);
});
