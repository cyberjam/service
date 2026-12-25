/** 보호 종료 동물 구역. 실종 동물이 이미 입양되거나 방사됐을 가능성을 확인하게 한다 */
import { OFFICIAL_LINKS } from '../../config.js';
import { button, element, externalLink, setChildren } from '../dom.js';
import { describeClosedNotices, describeOutcome } from './guideClosedText.js';

/** 외형이 비슷하고 가까운 순서. 소유자가 찾아간 동물은 우리 아이일 수 없어 뺀다 */
const findUnreturned = (notices, finder) =>
  notices
    .filter(({ isReturned }) => !isReturned)
    .sort(
      (a, b) =>
        finder.similarityOf(b) - finder.similarityOf(a) ||
        finder.distanceKm(a) - finder.distanceKm(b),
    );

const createNoticeRow = (notice) => {
  const { shelter, noticeNo } = notice;
  return element(
    'li',
    '',
    element('b', '', notice.summary),
    element('small', '', describeOutcome(notice)),
    element('small', '', `${shelter.name} ${shelter.tel} · ${noticeNo}`),
    externalLink('', '공식 사이트에서 보기', OFFICIAL_LINKS.notice(notice.id)),
  );
};

/** 사라지는 버튼 대신 목록으로 포커스를 옮겨, 화면 낭독기와 키보드가 이어서 읽게 한다 */
const expandList = (listButton, notices) => {
  const list = element('ul', 'detail-list', ...notices.map(createNoticeRow));
  list.tabIndex = -1;
  listButton.replaceWith(list);
  list.focus({ preventScroll: true });
};

/** 누르면 그 자리에 목록을 펼친다 */
const createListButton = (unreturned, totalCount) => {
  const prefix = unreturned.length < totalCount ? '나머지 ' : '';
  const label = `${prefix}${unreturned.length}마리 확인`;
  return button('secondary-button', label, ({ currentTarget }) =>
    expandList(currentTarget, unreturned),
  );
};

const createContent = (notices, finder, situation) => {
  const unreturned = findUnreturned(notices, finder);
  return [
    element('h3', '', '보호 종료 동물'),
    element('p', '', describeClosedNotices(notices, situation)),
    unreturned.length > 0 && createListButton(unreturned, notices.length),
  ];
};

/**
 * 자료를 받고 해당하는 동물이 있을 때만 나타난다.
 * @param {App} app
 * @param {GuideSituation} situation
 * @param {Promise<object>} moreRecordsRequest  보호 종료 공고. 받지 못하면 빈 객체
 */
export const createClosedSection = (
  { finder },
  situation,
  moreRecordsRequest,
) => {
  const section = element('section');
  section.hidden = true;
  moreRecordsRequest.then(({ closedNotices = [] }) => {
    const relevantNotices = closedNotices.filter((notice) =>
      finder.isRelevant(notice),
    );
    if (relevantNotices.length === 0) return;
    setChildren(section, ...createContent(relevantNotices, finder, situation));
    section.hidden = false;
  });
  return section;
};
