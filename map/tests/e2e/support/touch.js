/** 실제 손가락처럼 터치 이벤트를 보낸다. Playwright 의 tap 은 한 손가락만 지원한다 */

const STEP_MS = 40;
/** 짧은 스와이프도 여러 점을 지나야 브라우저가 속도를 계산한다 */
const MIN_STEPS = 5;
/** 길게 누르기로 인식하는 0.6초보다 길게 누른다 */
const HOLD_MS = 700;
/** 앞의 누르기에 빠르게 이어진 탭으로 보지 않게 그만큼 쉬었다가 누른다(longPress.js) */
const REST_MS = 350;

const between = ([fromX, fromY], [toX, toY], ratio) => [
  fromX + (toX - fromX) * ratio,
  fromY + (toY - fromY) * ratio,
];

/** 요소의 가운데. 손가락이 닿을 자리로 쓴다 */
export const centerOf = async (locator) => {
  const { x, y, width, height } = await locator.boundingBox();
  return [x + width / 2, y + height / 2];
};

/** @param {{ points: [number, number][], timeMs?: number }} touch  손가락마다의 [x, y]와 이벤트의 시각 */
const sendTouch = (session, type, { points, timeMs = Date.now() }) =>
  session.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    timestamp: timeMs / 1000,
  });

/** 손가락이 움직이는 동안의 위치와 이벤트의 시각 */
const listMoves = ({ from, to, durationMs }, startMs) => {
  const stepCount = Math.max(MIN_STEPS, Math.round(durationMs / STEP_MS));
  return Array.from({ length: stepCount }, (_, index) => {
    const ratio = (index + 1) / stepCount;
    return {
      points: from.map((point, finger) => between(point, to[finger], ratio)),
      timeMs: startMs + durationMs * ratio,
    };
  });
};

/**
 * 손가락을 from 에서 to 로 옮긴다. 두 손가락이면 차례로 닿는다.
 * 테스트하는 컴퓨터가 느려도 같은 속도로 움직인 것이 되게 이벤트의 시각을 정해서 보낸다.
 * @param {object} options
 * @param {[number, number][]} options.from  손가락마다 닿는 [x, y]
 * @param {[number, number][]} options.to
 * @param {number} options.durationMs
 * @param {() => Promise<void>} [options.onTouched]  손가락이 닿은 뒤, 움직이기 전에 할 일
 * @param {(touch: (points: [number, number][]) => Promise<void>) => Promise<void>} [options.onMoved]
 *   움직인 뒤, 떼기 전에 할 일. touch 로 다른 손가락을 더 댈 수 있다
 */
export const moveFingers = async (page, { onTouched, onMoved, ...path }) => {
  const { from, durationMs } = path;
  const session = await page.context().newCDPSession(page);
  const startMs = Date.now();
  const endMs = startMs + durationMs;
  const touch = (points, timeMs = endMs) =>
    sendTouch(session, 'touchStart', { points, timeMs });
  await touch(from.slice(0, 1), startMs);
  if (from.length > 1) await touch(from, startMs);
  await onTouched?.();
  const moves = listMoves(path, startMs);
  await moves.reduce(async (previous, move) => {
    await previous;
    await page.waitForTimeout(durationMs / moves.length);
    await sendTouch(session, 'touchMove', move);
  }, Promise.resolve());
  await onMoved?.(touch);
  await sendTouch(session, 'touchEnd', { points: [], timeMs: endMs });
};

/** 가로로 나란히 댄 두 손가락의 간격(px)을 gaps 의 첫 값에서 끝 값으로 바꾼다 */
export const spread = (page, { center: [x, y], gaps, durationMs }) => {
  const [from, to] = gaps.map((gap) => [
    [x - gap / 2, y],
    [x + gap / 2, y],
  ]);
  return moveFingers(page, { from, to, durationMs });
};

/** 한 손가락으로 끈다. from 과 to 는 [x, y] */
export const drag = (page, { from, to, durationMs = 200 }) =>
  moveFingers(page, { from: [from], to: [to], durationMs });

/**
 * 한 손가락으로 길게 누른다.
 * @param {object} options
 * @param {[number, number]} options.from
 * @param {[number, number]} [options.to]  누른 채 끌고 가서 뗄 자리
 * @param {() => Promise<void>} [options.onTouched]  손가락이 닿은 직후에 할 일
 */
export const longPress = async (page, { from, to = from, onTouched }) => {
  const session = await page.context().newCDPSession(page);
  await page.waitForTimeout(REST_MS);
  await sendTouch(session, 'touchStart', { points: [from] });
  await onTouched?.();
  await page.waitForTimeout(HOLD_MS);
  await sendTouch(session, 'touchMove', { points: [to] });
  await sendTouch(session, 'touchEnd', { points: [] });
};
