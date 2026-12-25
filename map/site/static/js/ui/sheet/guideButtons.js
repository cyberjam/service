/** 대응 방법 화면의 버튼과 링크 */
import { button, element, externalLink } from '../dom.js';
import { listActions } from './guideActions.js';

/** 외부 사이트 링크와 바로 아래에 붙이는 안내. 안내(note)가 없으면 링크만 만든다 */
export const createLinkWithNote = (
  { label, href, note },
  className = 'secondary-button',
) => [externalLink(className, label, href), note && element('p', 'note', note)];

const createAction = (app, action) => {
  const className = action.isPrimary ? 'primary-button' : 'secondary-button';
  return action.href
    ? createLinkWithNote(action, className)
    : button(className, action.label, () => action.onSelect(app));
};

/** 제안할 동작의 버튼 모음. 제안할 동작이 없으면 null */
export const createButtons = (app, situation) => {
  const actions = listActions(situation);
  if (actions.length === 0) return null;
  const nodes = actions.flatMap((action) => createAction(app, action));
  return element('div', 'guide-buttons', ...nodes);
};
