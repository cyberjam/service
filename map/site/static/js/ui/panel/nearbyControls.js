import { LARGEST_RADIUS_KM, RADIUS_STEPS_KM } from '../../config.js';
import {
  missingConditionText,
  reviewButtonLabel,
} from '../../domain/statusText.js';
import { ChoiceGroup } from './choiceGroup.js';
import { LostDaySelect } from './lostDaySelect.js';
import { SPECIES_CHOICES } from './speciesChoices.js';

/** 폭을 아끼려고 단위는 마지막 버튼에만 붙인다. '3 5 10 30km' */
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

  #guideButton = document.getElementById('guide-button');

  #reviewButton = document.getElementById('review-button');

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
    this.#guideButton.addEventListener('click', () => app.openGuide());
    this.#reviewButton.addEventListener('click', () => app.openNearby());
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
    this.#reviewButton.textContent = reviewButtonLabel(nearby);
    // 확인할 공고가 없으면 reviewButton 이 대응 방법을 연다
    this.#guideButton.hidden = nearby.unansweredCount === 0;
  }

  #renderQuestion(question) {
    this.#question.textContent = question;
    this.#question.hidden = question === '';
  }
}
