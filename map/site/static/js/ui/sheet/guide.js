/** 실종 대응 방법 화면. 공고를 모두 확인했거나 결과가 없을 때, 또는 직접 열었을 때 보여 준다 */
import { EVENTS } from '../../state/metrics.js';
import { element } from '../dom.js';
import { areActionsBelowTodo } from './guideActions.js';
import { createButtons } from './guideButtons.js';
import { createClosedSection } from './guideClosedNotices.js';
import { hasReviewedAll, readSituation } from './guideSituation.js';
import { GUIDE_TITLE, guideLead, guideNotes, guideTitle } from './guideText.js';
import { createTodoList } from './guideTodo.js';

const createParagraphs = (situation) => [
  element('p', 'lead', guideLead(situation)),
  ...guideNotes(situation).map((note) => element('p', '', note)),
];

/** 화면 제목이 이미 '실종 대응 방법'이면 구역 제목을 반복하지 않는다 */
const createTodoSection = (app, situation, moreRecordsRequest) =>
  element(
    'section',
    '',
    guideTitle(situation) !== GUIDE_TITLE && element('h3', '', GUIDE_TITLE),
    createTodoList(app, situation, moreRecordsRequest),
  );

const createBody = (app, situation) => {
  // 추가 자료를 받지 못해도 나머지 안내는 보여 준다
  const moreRecordsRequest = app.catalog.loadMore().catch(() => ({}));
  const buttons = createButtons(app, situation);
  const todo = createTodoSection(app, situation, moreRecordsRequest);
  return element(
    'div',
    'sheet-body guide',
    ...createParagraphs(situation),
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
