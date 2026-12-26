import { formatMonthDay } from '../../domain/dates.js';
import { setChildren } from '../dom.js';
import { drawOnChange } from '../drawOnChange.js';
import { icon } from '../icons.js';
import { REPLAY_MODE } from '../replayMode.js';

const ICON_SIZE = 18;

/** 재생 상태에 따라 한 버튼이 맡는 일 */
const PLAY = {
  iconName: 'play',
  label: '최근 2주 공고',
  spokenLabel: '최근 2주 공고 재생',
  onSelect: (replay) => replay.play(),
};
const STOP = {
  iconName: 'pause',
  label: '정지',
  spokenLabel: '정지',
  onSelect: (replay) => replay.pause(),
};
/** 멈춘 날짜 뒤의 공고가 지도에 없으므로 모든 공고로 돌아갈 방법을 둔다 */
const SHOW_ALL = {
  iconName: 'paw',
  label: '전체 보기',
  spokenLabel: '전체 보기',
  onSelect: (replay) => replay.end(),
};

const chooseAction = ({ mode, isRunning }) => {
  if (mode !== REPLAY_MODE.PLAYBACK) return PLAY;
  return isRunning ? STOP : SHOW_ALL;
};

/** 최근 2주 공고를 재생하는 버튼과 날짜 막대. 실종 위치를 지정하기 전에만 보인다 */
export class ReplayControls {
  #app;

  #button = document.getElementById('replay-button');

  #slider = document.getElementById('replay-slider');

  #drawButton = drawOnChange(({ iconName, label, spokenLabel }) => {
    this.#button.setAttribute('aria-label', spokenLabel);
    setChildren(this.#button, icon(iconName, ICON_SIZE), label);
  });

  constructor(app) {
    this.#app = app;
    this.#button.addEventListener('click', () =>
      chooseAction(app.replay).onSelect(app.replay),
    );
    this.#slider.addEventListener('input', () =>
      app.replay.seek(Number(this.#slider.value)),
    );
  }

  render() {
    const { replay } = this.#app;
    const isPlaybackOpen = replay.mode === REPLAY_MODE.PLAYBACK;
    this.#slider.hidden = !isPlaybackOpen;
    this.#drawButton(chooseAction(replay));
    if (isPlaybackOpen) this.#renderSlider(replay);
  }

  #renderSlider({ days, dayIndex, currentDay }) {
    const lastIndex = days.length - 1;
    const elapsedPercent = (dayIndex / lastIndex) * 100;
    this.#slider.max = lastIndex;
    this.#slider.value = dayIndex;
    this.#slider.style.setProperty('--replay-progress', `${elapsedPercent}%`);
    this.#slider.setAttribute('aria-valuetext', formatMonthDay(currentDay));
  }
}
