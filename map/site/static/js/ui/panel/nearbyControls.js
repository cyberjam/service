import { LARGEST_RADIUS_KM, RADIUS_STEPS_KM } from '../../config.js';
import { countAppearance } from '../../domain/appearance.js';
import { SPECIES_LABEL } from '../../domain/notice.js';
import { setChildren } from '../dom.js';
import { ChoiceGroup } from './choiceGroup.js';
import { DockItem } from './dockItem.js';
import { dockLabel } from './dockLabel.js';
import { LostDaySelect } from './lostDaySelect.js';
import { SPECIES_CHOICES } from './speciesChoices.js';
import {
  missingConditionText,
  nextActions,
  rejectedLabel,
} from './statusText.js';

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

  /** 하단 바가 있는 화면에서만 보인다. 다른 화면에서는 조건 칩 앞에 있다(filterChips.js) */
  #rejectedButton = document.getElementById('rejected-button');

  /** 지금 버튼에 연결된 동작. nextActions 의 결과 */
  #actions;

  #speciesChoices;

  #radiusChoices;

  #lostDaySelect;

  #speciesItem = new DockItem(document.getElementById('species-toggle'), {
    iconName: 'paw',
    name: '종류',
  });

  #radiusItem = new DockItem(document.getElementById('radius-toggle'), {
    iconName: 'range',
    name: '반경',
  });

  #featuresItem = new DockItem(document.getElementById('features-toggle'), {
    iconName: 'features',
    name: '특징',
  });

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
    this.#rejectedButton.addEventListener('click', () => app.openRejected());
  }

  hide() {
    this.#node.hidden = true;
  }

  /** @param {object} nearby  summarizeNearby 의 결과 */
  render(nearby) {
    const { state, finder } = this.#app;
    this.#node.hidden = false;
    this.#renderQuestion(missingConditionText(state));
    this.#speciesChoices.render(state.species);
    this.#radiusChoices.render(state.radiusKm);
    this.#lostDaySelect.render();
    this.#renderDockItems(state);
    this.#renderActions(nextActions(nearby));
    this.#renderDockCount(nearby);
    this.#renderRejected(finder.rejected().length);
  }

  #renderRejected(count) {
    this.#rejectedButton.hidden = count === 0;
    this.#rejectedButton.textContent = rejectedLabel(count);
  }

  #renderDockItems({ species, radiusKm, appearance }) {
    const featureCount = countAppearance(appearance);
    this.#speciesItem.render(SPECIES_LABEL[species] ?? '');
    this.#radiusItem.render(`${radiusKm}km`);
    this.#featuresItem.render(featureCount > 0 ? `${featureCount}개` : '');
  }

  /** 하단 바에는 제목이 없어 마리 수를 버튼에 적는다(dock.css) */
  #renderDockCount({ unansweredCount }) {
    const { dataset } = this.#primaryButton;
    if (this.#actions.primary.opensGuide) delete dataset.count;
    else dataset.count = unansweredCount;
  }

  #renderActions(actions) {
    const { primary, secondary } = actions;
    this.#actions = actions;
    this.#primaryButton.textContent = primary.label;
    this.#secondaryButton.hidden = secondary === null;
    if (secondary) {
      const { label, dockLabel: shortLabel } = secondary;
      setChildren(this.#secondaryButton, ...dockLabel(label, shortLabel));
    }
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
