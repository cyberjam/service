/** 아래로 쓸어내린 것으로 볼지, 닫을 만큼 내렸는지 판단한다 */

/** 이만큼 움직이면 방향을 판단한다. 누르면서 손가락이 조금 움직인 것과 구분한다 */
const SLOP_PX = 8;

/** 천천히 내려도 화면 높이의 이 비율을 넘으면 닫는다 */
const CLOSE_RATIO = 0.25;

/** 빠르게 쓸어내리면 이만큼만 내려도 닫는다 */
const FLICK_DISTANCE_PX = 40;
const FLICK_PX_PER_MS = 0.4;

/** 방향을 판단할 만큼 움직였는지 */
export const hasMoved = (start, end) =>
  Math.hypot(end.x - start.x, end.y - start.y) >= SLOP_PX;

/** 위로 스크롤하거나 옆으로 스와이프하는 것과 구분한다 */
export const isDownward = (start, end) =>
  end.y - start.y > Math.abs(end.x - start.x);

/** @param {{ distance: number, durationMs: number, height: number }} pull  내린 거리와 시간, 화면 높이 */
export const isPulledEnough = ({ distance, durationMs, height }) => {
  const isFlick =
    distance >= FLICK_DISTANCE_PX && distance / durationMs >= FLICK_PX_PER_MS;
  return isFlick || distance >= height * CLOSE_RATIO;
};
