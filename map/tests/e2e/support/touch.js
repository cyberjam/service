/** 실제 손가락처럼 터치 이벤트를 보낸다. Playwright 의 tap 은 한 손가락만 지원한다 */

const STEP_MS = 40;

const between = ([fromX, fromY], [toX, toY], ratio) => [
  fromX + (toX - fromX) * ratio,
  fromY + (toY - fromY) * ratio,
];

const sendTouch = (session, type, points) =>
  session.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map(([x, y], id) => ({ x, y, id })),
  });

/**
 * 손가락을 from 에서 to 로 옮긴다. 두 손가락이면 차례로 닿는다.
 * @param {object} options
 * @param {[number, number][]} options.from  손가락마다 닿는 [x, y]
 * @param {[number, number][]} options.to
 * @param {number} options.durationMs
 * @param {() => Promise<void>} [options.onTouched]  손가락이 닿은 뒤, 움직이기 전에 할 일
 */
export const moveFingers = async (
  page,
  { from, to, durationMs, onTouched },
) => {
  const session = await page.context().newCDPSession(page);
  await sendTouch(session, 'touchStart', from.slice(0, 1));
  if (from.length > 1) await sendTouch(session, 'touchStart', from);
  await onTouched?.();
  const stepCount = Math.round(durationMs / STEP_MS);
  const moves = Array.from({ length: stepCount }, (_, index) =>
    from.map((point, finger) =>
      between(point, to[finger], (index + 1) / stepCount),
    ),
  );
  await moves.reduce(async (previous, points) => {
    await previous;
    await page.waitForTimeout(STEP_MS);
    await sendTouch(session, 'touchMove', points);
  }, Promise.resolve());
  await sendTouch(session, 'touchEnd', []);
};

/** 한 손가락으로 끈다. from 과 to 는 [x, y] */
export const drag = (page, { from, to, durationMs = 200 }) =>
  moveFingers(page, { from: [from], to: [to], durationMs });
