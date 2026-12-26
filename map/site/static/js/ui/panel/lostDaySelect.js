import { setChildren } from '../dom.js';
import { drawOnChange } from '../drawOnChange.js';
import { icon } from '../icons.js';
import { dockLabel } from './dockLabel.js';
import {
  listLostDayOptions,
  lostDayLabel,
  lostDayValue,
} from './lostDayOptions.js';

/** 실종일 선택. 투명한 select 를 겹쳐 두어, 누르면 기기의 기본 선택창이 열린다 */
export class LostDaySelect {
  #app;

  #box = document.getElementById('lost-day');

  #label = document.getElementById('lost-day-label');

  #select = document.getElementById('lost-day-select');

  #options = [];

  #drawOptions = drawOnChange((options) => {
    this.#options = options;
    setChildren(
      this.#select,
      ...options.map(({ value, label }) => new Option(label, value)),
    );
  });

  constructor(app) {
    this.#app = app;
    this.#box.prepend(icon('calendar'));
    this.#select.addEventListener('change', () =>
      app.setLostDay(this.#options[this.#select.selectedIndex]),
    );
  }

  render() {
    const { state, catalog } = this.#app;
    this.#drawOptions(listLostDayOptions(catalog.meta, state));
    this.#select.value = lostDayValue(state);
    this.#box.classList.toggle('selected', state.lostDay !== '');
    const label = lostDayLabel(state);
    setChildren(this.#label, ...dockLabel(label, label.replace(/ 실종$/, '')));
  }
}
