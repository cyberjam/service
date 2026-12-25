/** 터치 화면의 좌우 스와이프 감지 */
import { DIRECTION } from '../../domain/reviewSession.js';

const MIN_DISTANCE_PX = 56;

/** 세로 스크롤과 구분하기 위해, 가로 이동이 세로 이동의 이 배수를 넘어야 한다 */
const MIN_HORIZONTAL_RATIO = 1.8;

const PASSIVE = { passive: true };

const positionOf = ({ clientX, clientY }) => ({ x: clientX, y: clientY });

/** 왼쪽으로 스와이프하면 다음, 오른쪽이면 이전. 스와이프가 아니면 null */
export const swipeDirection = (start, end) => {
  const deltaX = end.x - start.x;
  const deltaY = end.y - start.y;
  const distance = Math.abs(deltaX);
  const isSwipe =
    distance > MIN_DISTANCE_PX &&
    distance > Math.abs(deltaY) * MIN_HORIZONTAL_RATIO;
  if (!isSwipe) return null;
  return deltaX < 0 ? DIRECTION.NEXT : DIRECTION.PREVIOUS;
};

/**
 * 스와이프하면 방향(DIRECTION)을 알린다.
 * @param {HTMLElement} node
 * @param {object} options
 * @param {(target: Element) => number[]} options.allowedDirections
 *   터치한 요소에서 허용할 방향. 스와이프 중에 요소가 스크롤되므로 터치를 시작할 때 확인한다
 * @param {(direction: number) => void} options.onSwipe
 */
export const listenToSwipe = (node, { allowedDirections, onSwipe }) => {
  let start = null;
  let directions = [];

  const onTouchStart = ({ touches, target }) => {
    start = positionOf(touches[0]);
    directions = touches.length === 1 ? allowedDirections(target) : [];
  };
  const onTouchEnd = ({ changedTouches }) => {
    const direction = swipeDirection(start, positionOf(changedTouches[0]));
    if (directions.includes(direction)) onSwipe(direction);
  };
  node.addEventListener('touchstart', onTouchStart, PASSIVE);
  node.addEventListener('touchend', onTouchEnd, PASSIVE);
};
