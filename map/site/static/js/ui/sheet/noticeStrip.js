/** 카드 위에 표시하는 공고 목록: 썸네일과 이전·다음 버튼 */
import { DIRECTION } from '../../domain/reviewSession.js';
import { VERDICT } from '../../domain/verdict.js';
import { button, element } from '../dom.js';
import { icon } from '../icons.js';
import { createNoticeFace } from '../noticeFace.js';

const ARROW_ICON_SIZE = 22;

const VERDICT_CLASS = {
  [VERDICT.HELD]: 'held',
  [VERDICT.CANDIDATE]: 'candidate',
};

const createThumb = ({ notice, index, isCurrent, verdict }, onSelect) => {
  const verdictClass = VERDICT_CLASS[verdict] ?? '';
  const thumb = button(`thumb ${verdictClass}`, createNoticeFace(notice), () =>
    onSelect(index),
  );
  thumb.setAttribute(
    'aria-label',
    `${index + 1}번째 공고, ${notice.breedLabel}`,
  );
  if (isCurrent) thumb.setAttribute('aria-current', 'true');
  // 키보드로는 방향키로 넘긴다. 썸네일마다 멈추면 응답 버튼까지 Tab 을 수십 번 눌러야 한다
  else thumb.tabIndex = -1;
  return thumb;
};

const createArrow = ({ iconName, label, targetIndex }, onSelect) => {
  const arrow = button('icon-button', icon(iconName, ARROW_ICON_SIZE), () =>
    onSelect(targetIndex),
  );
  arrow.setAttribute('aria-label', label);
  arrow.disabled = targetIndex === null;
  return arrow;
};

/**
 * 응답하지 않고 다른 공고로 이동할 수 있게 한다.
 * @param {ReviewSession} session
 * @param {(index: number) => void} onSelect
 */
export const createNoticeStrip = (session, onSelect) => {
  const thumbs = session.neighbors.map((item) => createThumb(item, onSelect));
  const previous = {
    iconName: 'prev',
    label: '이전 공고',
    targetIndex: session.step(DIRECTION.PREVIOUS),
  };
  const next = {
    iconName: 'next',
    label: '다음 공고',
    targetIndex: session.step(DIRECTION.NEXT),
  };
  return element(
    'div',
    'notice-strip',
    createArrow(previous, onSelect),
    element('div', 'thumbs', ...thumbs),
    createArrow(next, onSelect),
  );
};

/** 현재 썸네일을 가운데로 스크롤한다. 너비를 측정하므로 DOM 에 추가한 뒤에 호출한다 */
export const centerCurrentThumb = (strip) => {
  const thumbs = strip.querySelector('.thumbs');
  const current = thumbs.querySelector('[aria-current]');
  const margin = (thumbs.clientWidth - current.offsetWidth) / 2;
  thumbs.scrollLeft = current.offsetLeft - margin;
};
