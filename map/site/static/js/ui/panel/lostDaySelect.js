import { formatShortDay } from '../../domain/dates.js';
import { setChildren } from '../dom.js';
import { drawOnChange } from '../drawOnChange.js';
import { listLostDayOptions } from './lostDayOptions.js';

/** 실종일 선택. 투명한 select 를 겹쳐 두어, 누르면 기기의 기본 선택창이 열린다 */
export class LostDaySelect {
  #app;

  #box = document.getElementById('lost-day');

  #label = document.getElementById('lost-day-label');

  #select = document.getElementById('lost-day-select');

  #drawOptions = drawOnChange((options) =>
    setChildren(
      this.#select,
      ...options.map(({ value, label }) => new Option(label, value)),
    ),
  );

  constructor(app) {
    this.#app = app;
    this.#select.addEventListener('change', () =>
      app.setLostDay(this.#select.value),
    );
  }

  render() {
    const { state, catalog } = this.#app;
    const { lostDay } = state;
    this.#drawOptions(listLostDayOptions(catalog.meta, lostDay));
    this.#select.value = lostDay;
    this.#box.classList.toggle('selected', lostDay !== '');
    this.#label.textContent = lostDay
      ? `${formatShortDay(lostDay)} 실종`
      : '실종일';
  }
}
