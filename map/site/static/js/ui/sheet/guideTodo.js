/** 실종 대응 방법 체크리스트 */
import { element } from '../dom.js';
import { createLinkWithNote } from './guideButtons.js';
import { createContactItem } from './guideContacts.js';
import {
  COMMUNITY_POST,
  describeFieldSearch,
  describeLossReport,
  describeRecheck,
} from './guideTasks.js';

const createItem = ({ title, text, links = [] }) =>
  element(
    'li',
    '',
    element('b', '', title),
    element('p', '', text),
    ...links.flatMap((link) => createLinkWithNote(link)),
  );

/**
 * 먼저 할 일부터 번호를 매긴 목록을 만든다.
 * @param {App} app
 * @param {GuideSituation} situation
 * @param {Promise<object>} moreRecordsRequest  보호소 연락처에 필요한 추가 자료
 */
export const createTodoList = (app, situation, moreRecordsRequest) =>
  element(
    'ol',
    'todo',
    createItem(describeFieldSearch(situation)),
    createContactItem(app, situation, moreRecordsRequest),
    createItem(describeLossReport(situation)),
    createItem(COMMUNITY_POST),
    createItem(describeRecheck(situation)),
  );
