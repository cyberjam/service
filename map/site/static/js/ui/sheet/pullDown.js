/** 공고 상세나 크게 본 사진을 아래로 쓸어내려 닫기 */
import { prefersReducedMotion } from '../dom.js';
import { listenToTouch, positionOf } from '../touch.js';
import {
  hasMoved,
  isDownward,
  isPulledEnough,
  isReversed,
} from './pullDistance.js';

const SLIDE_MS = 180;

/** 손가락을 댄 뒤의 단계 */
const PHASE = {
  /** 아직 방향을 모른다 */
  TOUCHED: 'touched',
  PULLING: 'pulling',
  /** 스크롤하거나 옆으로 스와이프하는 중이거나, 내리기가 끝났다 */
  IGNORED: 'ignored',
};

/** 손가락 하나를 대고 뗄 때까지. 아래로 움직이면 화면이 손가락을 따라 내려간다 */
class Pull {
  #surface;

  #start;

  #phase = PHASE.TOUCHED;

  /** 내리기 시작한 시각 */
  #startedAt = null;

  #distance = 0;

  /** 가장 많이 내렸을 때의 거리 */
  #maxDistance = 0;

  /** 손을 뗀 뒤 화면을 옮기는 애니메이션 */
  #slide = null;

  /**
   * @param {HTMLElement} surface
   * @param {{ x: number, y: number }} start  손가락이 닿은 위치
   */
  constructor(surface, start) {
    this.#surface = surface;
    this.#start = start;
  }

  follow(event) {
    const end = positionOf(event.touches[0]);
    if (this.#phase === PHASE.TOUCHED) this.#judge(end, event.timeStamp);
    if (this.#phase !== PHASE.PULLING) return;
    // iOS 가 먼저 스크롤로 판단했으면 막을 수 없지만, 이미 맨 위라서 스크롤되지 않는다
    if (event.cancelable) event.preventDefault();
    this.#distance = Math.max(0, end.y - this.#start.y);
    this.#maxDistance = Math.max(this.#maxDistance, this.#distance);
    // 3D 로 적어야 휴대폰에서 끊기지 않고 따라 내려간다
    this.#surface.style.transform = `translate3d(0, ${this.#distance}px, 0)`;
  }

  /** 충분히 내렸으면 화면 아래로 내보낸 뒤 onClose 를 호출하고, 아니거나 위로 되돌리는 중이면 제자리에 둔다 */
  release({ type, timeStamp }, onClose) {
    if (this.#phase !== PHASE.PULLING) return;
    this.#phase = PHASE.IGNORED;
    const isClosing = type === 'touchend' && this.#isEnough(timeStamp);
    if (isClosing) this.#slideTo('100%', () => onClose(this.#surface));
    else this.#slideTo('0');
  }

  /** 화면을 바로 제자리에 둔다. 손가락이 아직 닿아 있어도 더 따라가지 않는다 */
  cancel() {
    this.#phase = PHASE.IGNORED;
    this.#slide?.cancel();
    this.#surface.style.transform = '';
  }

  #judge(end, time) {
    if (!hasMoved(this.#start, end)) return;
    this.#phase = isDownward(this.#start, end) ? PHASE.PULLING : PHASE.IGNORED;
    this.#startedAt = time;
  }

  #isEnough(time) {
    const distance = this.#distance;
    if (isReversed({ distance, maxDistance: this.#maxDistance })) return false;
    return isPulledEnough({
      distance,
      durationMs: time - this.#startedAt,
      height: this.#surface.offsetHeight,
    });
  }

  #slideTo(position, onArrive = () => {}) {
    const { style } = this.#surface;
    const slide = this.#surface.animate(
      { transform: [style.transform, `translate3d(0, ${position}, 0)`] },
      {
        duration: prefersReducedMotion() ? 0 : SLIDE_MS,
        easing: 'ease-out',
        fill: 'forwards',
      },
    );
    style.transform = '';
    slide.onfinish = () => {
      onArrive();
      // transform 이 남으면 다시 연 카드가 화면 아래에 머물고, 크게 본 사진이 화면 전체로 커지지 않는다
      slide.cancel();
    };
    this.#slide = slide;
  }
}

/**
 * @param {HTMLElement} node
 * @param {object} options
 * @param {(target: Element) => HTMLElement|null} options.findSurface
 *   터치한 요소에서 쓸어내릴 때 움직일 화면. 쓸어내릴 수 없으면 null
 * @param {(surface: HTMLElement) => void} options.onClose  내린 화면을 닫는다
 * @returns {() => void}  화면이 바뀌거나 닫힐 때 내리던 것을 취소하는 함수
 */
export const listenToPullDown = (node, { findSurface, onClose }) => {
  let pull = null;

  const onRelease = (event) => pull?.release(event, onClose);
  const onTouchStart = (event) => {
    onRelease(event); // 내리는 사이에 다른 손가락이 닿으면 되돌린다
    const { touches, target } = event;
    const surface = touches.length === 1 ? findSurface(target) : null;
    pull = surface && new Pull(surface, positionOf(touches[0]));
  };
  listenToTouch(node, {
    touchstart: onTouchStart,
    touchmove: (event) => pull?.follow(event),
    touchend: onRelease,
    touchcancel: onRelease,
  });
  return () => pull?.cancel();
};
