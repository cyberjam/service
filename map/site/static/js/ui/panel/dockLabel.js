import { element } from '../dom.js';

/** 하단 바가 있는 화면에서만 짧게 줄여 보이는 문구. 어느 쪽을 보일지는 dock.css 가 정한다 */
export const dockLabel = (label, shortLabel = label) => [
  element('span', 'wide-label', label),
  element('span', 'short-label', shortLabel),
];
