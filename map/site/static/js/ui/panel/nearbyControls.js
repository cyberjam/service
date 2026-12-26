import { LARGEST_RADIUS_KM, RADIUS_STEPS_KM } from '../../config.js';
import { ChoiceGroup } from './choiceGroup.js';
import { LostDaySelect } from './lostDaySelect.js';
import { SPECIES_CHOICES } from './speciesChoices.js';
import { missingConditionText, nextActions } from './statusText.js';

/** 폭을 아끼려고 단위는 마지막 버튼에만 붙인다 */
const RADIUS_CHOICES = RADIUS_STEPS_KM.map((radiusKm) => ({
  value: radiusKm,
  label: radiusKm === LARGEST_RADIUS_KM ? `${radiusKm}km` : `${radiusKm}`,
  spokenLabel: `${radiusKm}킬로미터`,
}));

/** 실종 위치를 지정한 뒤의 조건 선택과 다음 행동 */
export class NearbyControls {
  #app;

  #node = document.getElementById('nearby-controls');

  #question = document.getElementById('condition-question');

  #primaryButton = document.getElementById('primary-action');

  #secondaryButton = document.getElementById('secondary-action');

  /** 지금 버튼에 연결된 동작. nextActions 의 결과 */
  #actions;

  #speciesChoices;

  #radiusChoices;

  #lostDaySelect;

  constructor(app) {
    this.#app = app;
    this.#speciesChoices = new ChoiceGroup(
      document.getElementById('species-choices'),
      SPECIES_CHOICES,
      (species) => app.toggleSpecies(species),
    );
    this.#radiusChoices = new ChoiceGroup(
      document.getElementById('radius-choices'),
      RADIUS_CHOICES,
      (radiusKm) => app.setRadius(radiusKm),
    );
    this.#lostDaySelect = new LostDaySelect(app);
    this.#primaryButton.addEventListener('click', () =>
      this.#run(this.#actions.primary),
    );
    this.#secondaryButton.addEventListener('click', () =>
      this.#run(this.#actions.secondary),
    );
  }

  hide() {
    this.#node.hidden = true;
  }

  /** @param {object} nearby  summarizeNearby 의 결과 */
  render(nearby) {
    const { state } = this.#app;
    this.#node.hidden = false;
    this.#renderQuestion(missingConditionText(state));
    this.#speciesChoices.render(state.species);
    this.#radiusChoices.render(state.radiusKm);
    this.#lostDaySelect.render();
    this.#renderActions(nextActions(nearby));
  }

  #renderActions(actions) {
    const { primary, secondary } = actions;
    this.#actions = actions;
    this.#primaryButton.textContent = primary.label;
    this.#secondaryButton.hidden = secondary === null;
    this.#secondaryButton.textContent = secondary?.label ?? '';
  }

  #run({ opensGuide }) {
    if (opensGuide) this.#app.openGuide();
    else this.#app.openNearby();
  }

  #renderQuestion(question) {
    this.#question.textContent = question;
    this.#question.hidden = question === '';
  }
}
