import { formatMonthDay } from '../../domain/dates.js';
import { element, setChildren } from '../dom.js';
import { drawOnChange } from '../drawOnChange.js';
import { icon } from '../icons.js';
import { REPLAY_MODE } from '../replayMode.js';

const ICON_SIZE = 20;

const PLAY = {
  iconName: 'play',
  label: '2주',
  spokenLabel: '최근 2주 공고 재생',
};
const STOP = { iconName: 'pause', label: '정지', spokenLabel: '정지' };

/** 최근 2주 공고를 재생하는 버튼과 날짜 막대. 실종 위치를 지정하기 전에만 보인다 */
export class ReplayControls {
  #app;

  #button = document.getElementById('replay-button');

  #slider = document.getElementById('replay-slider');

  #drawButton = drawOnChange(({ iconName, label, spokenLabel }) => {
    this.#button.setAttribute('aria-label', spokenLabel);
    setChildren(
      this.#button,
      icon(iconName, ICON_SIZE),
      element('small', '', label),
    );
  });

  constructor(app) {
    this.#app = app;
    this.#button.addEventListener('click', () => app.replay.togglePlayback());
    this.#slider.addEventListener('input', () =>
      app.replay.seek(Number(this.#slider.value)),
    );
  }

  render() {
    const { state, replay } = this.#app;
    const isPlaybackOpen = replay.mode === REPLAY_MODE.PLAYBACK;
    this.#button.hidden = state.place !== null;
    this.#slider.hidden = !isPlaybackOpen;
    this.#drawButton(replay.isPlaying ? STOP : PLAY);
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
