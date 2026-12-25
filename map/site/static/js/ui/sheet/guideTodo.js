/** 실종 대응 방법 체크리스트 */
import { element } from '../dom.js';
import { createLinkWithNote } from './guideButtons.js';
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
 * @param {GuideSituation} situation
 * @param {HTMLElement} contactItem  '관할 보호소에 전화' 항목
 */
export const createTodoList = (situation, contactItem) =>
  element(
    'ol',
    'todo',
    createItem(describeFieldSearch(situation)),
    contactItem,
    createItem(describeLossReport(situation)),
    createItem(COMMUNITY_POST),
    createItem(describeRecheck(situation)),
  );
