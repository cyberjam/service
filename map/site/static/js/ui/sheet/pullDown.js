/** 공고 상세나 크게 본 사진을 아래로 쓸어내려 닫기 */
import { prefersReducedMotion } from '../dom.js';
import { hasMoved, isDownward, isPulledEnough } from './pullDistance.js';

const SLIDE_MS = 180;

const PASSIVE = { passive: true };

/** 손가락을 댄 뒤의 단계 */
const PHASE = {
  /** 아직 방향을 모른다 */
  TOUCHED: 'touched',
  PULLING: 'pulling',
  /** 스크롤하거나 옆으로 스와이프하는 중이다 */
  IGNORED: 'ignored',
};

const positionOf = ({ clientX, clientY }) => ({ x: clientX, y: clientY });

/** 손가락 하나를 대고 뗄 때까지. 아래로 움직이면 화면이 손가락을 따라 내려간다 */
class Pull {
  #surface;

  #start;

  #phase = PHASE.TOUCHED;

  /** 내리기 시작한 시각 */
  #startedAt = null;

  #distance = 0;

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
    // 3D 로 적어야 휴대폰에서 끊기지 않고 따라 내려간다
    this.#surface.style.transform = `translate3d(0, ${this.#distance}px, 0)`;
  }

  /** 충분히 내렸으면 화면 아래로 내보낸 뒤 onClose 를 호출하고, 아니면 제자리로 되돌린다 */
  release({ type, timeStamp }, onClose) {
    if (this.#phase !== PHASE.PULLING) return;
    const isClosing = type === 'touchend' && this.#isEnough(timeStamp);
    if (isClosing) this.#slideTo('100%', onClose);
    else this.#slideTo('0');
  }

  #judge(end, time) {
    if (!hasMoved(this.#start, end)) return;
    this.#phase = isDownward(this.#start, end) ? PHASE.PULLING : PHASE.IGNORED;
    this.#startedAt = time;
  }

  #isEnough(time) {
    return isPulledEnough({
      distance: this.#distance,
      durationMs: time - this.#startedAt,
      height: this.#surface.offsetHeight,
    });
  }

  async #slideTo(position, onArrive = () => {}) {
    const { style } = this.#surface;
    const animation = this.#surface.animate(
      { transform: [style.transform, `translate3d(0, ${position}, 0)`] },
      {
        duration: prefersReducedMotion() ? 0 : SLIDE_MS,
        easing: 'ease-out',
        fill: 'forwards',
      },
    );
    style.transform = '';
    await animation.finished;
    onArrive();
    // 카드에 transform 이 남아 있으면 크게 본 사진이 화면 전체로 커지지 않는다
    animation.cancel();
  }
}

/**
 * @param {HTMLElement} node
 * @param {object} options
 * @param {(target: Element) => HTMLElement|null} options.findSurface
 *   터치한 요소에서 쓸어내릴 때 움직일 화면. 쓸어내릴 수 없으면 null
 * @param {() => void} options.onClose
 */
export const listenToPullDown = (node, { findSurface, onClose }) => {
  let pull = null;

  const onRelease = (event) => {
    pull?.release(event, onClose);
    pull = null;
  };
  const onTouchStart = (event) => {
    onRelease(event); // 내리는 사이에 다른 손가락이 닿으면 되돌린다
    const { touches, target } = event;
    const surface = touches.length === 1 ? findSurface(target) : null;
    if (surface) pull = new Pull(surface, positionOf(touches[0]));
  };
  const onTouchMove = (event) => pull?.follow(event);
  node.addEventListener('touchstart', onTouchStart, PASSIVE);
  node.addEventListener('touchmove', onTouchMove, { passive: false });
  node.addEventListener('touchend', onRelease, PASSIVE);
  node.addEventListener('touchcancel', onRelease, PASSIVE);
};
