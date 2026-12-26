/** 실종 대응 방법 화면. 공고를 모두 확인했거나 결과가 없을 때, 또는 직접 열었을 때 보여 준다 */
import { EVENTS } from '../../state/metrics.js';
import { element } from '../dom.js';
import { areActionsBelowTodo } from './guideActions.js';
import { createButtons } from './guideButtons.js';
import { createClosedSection } from './guideClosedNotices.js';
import { createContacts } from './guideContacts.js';
import { hasReviewedAll, readSituation } from './guideSituation.js';
import { GUIDE_TITLE, guideLead, guideNotes, guideTitle } from './guideText.js';
import { createTodoList } from './guideTodo.js';

/** 화면 제목이 이미 '실종 대응 방법'이면 구역 제목을 반복하지 않는다 */
const createTodoSection = (situation, contactItem) =>
  element(
    'section',
    '',
    guideTitle(situation) !== GUIDE_TITLE && element('h3', '', GUIDE_TITLE),
    createTodoList(situation, contactItem),
  );

const createBody = (app, situation) => {
  // 추가 자료를 받지 못해도 나머지 안내는 보여 준다
  const moreRecordsRequest = app.catalog.loadMore().catch(() => ({}));
  const contacts = createContacts(app, situation, moreRecordsRequest);
  const buttons = createButtons(app, situation);
  const todo = createTodoSection(situation, contacts.item);
  return element(
    'div',
    'sheet-body guide',
    element('p', 'lead', guideLead(situation)),
    // 우리 아이 후보가 있으면 그 공고의 보호소가 먼저다. 후보의 연락처는 아래 버튼으로 연다
    situation.candidateCount === 0 && contacts.first,
    ...guideNotes(situation).map((note) => element('p', '', note)),
    ...(areActionsBelowTodo(situation) ? [todo, buttons] : [buttons, todo]),
    createClosedSection(app, situation, moreRecordsRequest),
  );
};

/**
 * 화면의 제목과 본문을 만들고, 공고를 모두 확인한 상태로 열렸으면 집계한다.
 * 머리글, 포커스, 지도 이동은 Sheet 가 맡는다.
 * @param {App} app
 * @returns {{ title: string, body: HTMLElement }}
 */
export const createGuide = (app) => {
  const situation = readSituation(app);
  if (hasReviewedAll(situation)) app.metrics.track(EVENTS.REVIEW_DONE);
  return { title: guideTitle(situation), body: createBody(app, situation) };
};
