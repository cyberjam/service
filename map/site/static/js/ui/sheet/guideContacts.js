/** 대응 방법의 보호소 연락처: 가장 먼저 전화할 곳과 '관할 보호소에 전화' 항목 */
import { findShelterContacts } from '../../domain/shelterDirectory.js';
import { EVENTS } from '../../state/metrics.js';
import { button, element, setChildren, telLink } from '../dom.js';
import {
  CALL_SHELTER_TASK,
  contactKind,
  describeContact,
  describeContactTask,
  describePublicOffice,
} from './guideContactText.js';

/** 추가 자료가 이보다 늦으면 먼저 받은 공고만으로 보호소를 안내한다 */
const SLOW_LOADING_MS = 1500;

/** 전화 앱을 여는 링크. 사용 횟수를 집계한다 */
const createCallLink = (app, { name, tel }) => {
  const link = telLink('', '전화', tel);
  link.setAttribute('aria-label', `${name}에 전화 걸기`);
  link.addEventListener('click', () => app.metrics.track(EVENTS.CALL_SHELTER));
  return link;
};

const createCopyButton = (app, { name, tel }) => {
  const copyButton = button('', '복사', () => app.copy(tel, '전화번호를'));
  copyButton.setAttribute('aria-label', `${name} 전화번호 복사`);
  return copyButton;
};

const createPhoneLine = (app, shelter) =>
  element(
    'div',
    'phone-line',
    element('strong', '', shelter.tel),
    createCallLink(app, shelter),
    createCopyButton(app, shelter),
  );

const createLoadingRow = () => element('li', '', '연락처 조회 중…');

/** 이유와 설명은 빼고, 바로 전화할 수 있게 번호만 크게 보여 준다 */
const createFirstRow = (app, contact) =>
  element(
    'li',
    '',
    element('small', '', contactKind(contact)),
    element('b', '', contact.shelter.name),
    createPhoneLine(app, contact.shelter),
  );

const createContactRow = (app, contact, situation) =>
  element(
    'li',
    '',
    element('b', '', contact.shelter.name),
    element('small', '', describeContact(contact, situation)),
    createPhoneLine(app, contact.shelter),
  );

const createPart = (part) =>
  typeof part === 'string' ? part : telLink('', part.label, part.tel);

const createContent = ({ title, text }, rows, situation) => [
  element('b', '', title),
  element('p', '', text),
  element('ul', 'detail-list', ...rows),
  element('p', 'note', ...describePublicOffice(situation).map(createPart)),
];

const createLoadedContent = (app, contacts, situation) => {
  const task = describeContactTask(contacts, situation);
  const rows = contacts.map((contact) =>
    createContactRow(app, contact, situation),
  );
  return createContent(task, rows, situation);
};

/**
 * 보호소를 찾아 알린다. 추가 자료가 늦으면 먼저 받은 공고만으로 찾고, 받은 뒤 다시 찾는다.
 * @param {App} app
 * @param {string} district  실종 위치의 시·군·구
 * @param {{ moreRecordsRequest: Promise<object>, onFound: Function }} options
 */
const watchContacts = (app, district, { moreRecordsRequest, onFound }) => {
  // app.finder 는 실종 조건이 바뀌면 교체되므로 화면을 연 시점의 것을 계속 쓴다
  const search = { finder: app.finder, district };
  const report = (moreRecords) => {
    const records = { notices: app.catalog.notices, ...moreRecords };
    onFound(findShelterContacts(records, search));
  };
  const slowTimer = setTimeout(() => report({}), SLOW_LOADING_MS);
  moreRecordsRequest.then((moreRecords) => {
    clearTimeout(slowTimer);
    report(moreRecords);
  });
};

/**
 * 연락처를 표시할 자리를 만들고, 보호소를 찾으면 채운다.
 * @param {App} app
 * @param {GuideSituation} situation
 * @param {Promise<object>} moreRecordsRequest  보호 종료 공고와 공식 보호소 목록. 받지 못하면 빈 객체
 * @returns {{ first: HTMLElement, item: HTMLElement }}
 *   first 는 가장 먼저 전화할 보호소, item 은 모든 보호소를 안내하는 체크리스트 항목
 */
export const createContacts = (app, situation, moreRecordsRequest) => {
  const loadingContent = createContent(
    CALL_SHELTER_TASK,
    [createLoadingRow()],
    situation,
  );
  const first = element('ul', 'detail-list', createLoadingRow());
  const item = element('li', '', ...loadingContent);
  const onFound = (contacts) => {
    const firstRows = contacts
      .slice(0, 1)
      .map((contact) => createFirstRow(app, contact));
    setChildren(first, ...firstRows);
    setChildren(item, ...createLoadedContent(app, contacts, situation));
  };
  watchContacts(app, situation.district, { moreRecordsRequest, onFound });
  return { first, item };
};
