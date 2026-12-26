/** 터치 화면의 좌우 스와이프 감지 */
import { DIRECTION } from '../../domain/reviewSession.js';

const MIN_DISTANCE_PX = 40;

/** 이만큼 움직이면 스크롤인지 스와이프인지 판단한다 */
const SLOP_PX = 8;

/** 세로 스크롤과 구분하기 위해, 가로 이동이 세로 이동의 이 배수를 넘어야 한다 */
const MIN_HORIZONTAL_RATIO = 1.2;

const PASSIVE = { passive: true };

const positionOf = ({ clientX, clientY }) => ({ x: clientX, y: clientY });

/** 왼쪽으로 스와이프하면 다음, 오른쪽이면 이전. 스와이프가 아니면 null */
export const swipeDirection = (start, end, minDistance = MIN_DISTANCE_PX) => {
  const deltaX = end.x - start.x;
  const deltaY = end.y - start.y;
  const distance = Math.abs(deltaX);
  const isSwipe =
    distance >= minDistance &&
    distance > Math.abs(deltaY) * MIN_HORIZONTAL_RATIO;
  if (!isSwipe) return null;
  return deltaX < 0 ? DIRECTION.NEXT : DIRECTION.PREVIOUS;
};

const isScroll = (start, end) => {
  const distance = Math.abs(end.y - start.y);
  return distance >= SLOP_PX && distance > Math.abs(end.x - start.x);
};

/**
 * 스와이프하면 방향(DIRECTION)을 알린다.
 * @param {HTMLElement} node
 * @param {object} options
 * @param {(target: Element) => number[]} options.allowedDirections
 *   터치한 요소에서 허용할 방향. 스와이프 중에 요소가 스크롤되므로 터치를 시작할 때 확인한다
 * @param {(target: Element) => boolean} options.scrollsSideways  좌우로 스크롤되는 요소인지
 * @param {(direction: number) => void} options.onSwipe
 */
export const listenToSwipe = (
  node,
  { allowedDirections, scrollsSideways, onSwipe },
) => {
  let start = null;
  let directions = [];
  let isScroller = false;

  const onTouchStart = ({ touches, target }) => {
    start = positionOf(touches[0]);
    directions = touches.length === 1 ? allowedDirections(target) : [];
    isScroller = scrollsSideways(target);
  };
  /**
   * 세로로 스크롤하기 시작했으면 옆에서 끝나도 스와이프로 보지 않는다.
   * 가로로 움직이는 동안에는 브라우저가 스크롤하지 않게 막는다. 막지 않으면 빠르게 넘긴 뒤
   * 1초쯤 스크롤 관성이 남아, 그사이에 누른 버튼이 관성을 멈추는 탭으로 처리된다(안드로이드 크롬).
   */
  const onTouchMove = (event) => {
    const end = positionOf(event.touches[0]);
    if (isScroll(start, end)) directions = [];
    const isSwiping =
      directions.length > 0 && swipeDirection(start, end, SLOP_PX) !== null;
    if (isSwiping && !isScroller && event.cancelable) event.preventDefault();
  };
  const onTouchEnd = ({ changedTouches }) => {
    const direction = swipeDirection(start, positionOf(changedTouches[0]));
    if (directions.includes(direction)) onSwipe(direction);
  };
  node.addEventListener('touchstart', onTouchStart, PASSIVE);
  node.addEventListener('touchmove', onTouchMove, { passive: false });
  node.addEventListener('touchend', onTouchEnd, PASSIVE);
};
