import { editResponse, hideNewNotices } from './support/editResponse.js';
import { MapPage } from './support/mapPage.js';
import { CROWDED_TOWN, TOWN_WITH_CLOSED_NOTICE } from './support/sampleSite.js';
import { expect, test } from './support/test.js';

const nextNoticeButton = (map) =>
  map.sheet.getByRole('button', { name: '다음 공고' });

const undoButton = (map) => map.toast.getByRole('button', { name: '되돌리기' });

const candidateButton = (page) =>
  page.getByRole('button', { name: '우리 아이 후보 1마리' });

/** 보호 중이던 공고가 입양된 자료를 준다 */
const adopt = async (page, noticeNo) => {
  let adopted;
  await editResponse(page, 'core.json', ({ notices, ...core }) => {
    adopted = notices.find((notice) => notice.noticeNo === noticeNo);
    return { ...core, notices: notices.filter((notice) => notice !== adopted) };
  });
  await editResponse(page, 'more.json', ({ closed, ...more }) => ({
    ...more,
    closed: [...closed, { ...adopted, outcome: 'adopted' }],
  }));
};

test('우리 아이 후보의 보호가 끝나면 결과와 보호소 연락처를 알려 준다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  await map.startReview();
  const noticeNo = await map.sheet.getByText(/^예시-/).innerText();
  await map.answer('우리 아이 같아요');
  await adopt(page, noticeNo);
  await map.reload();

  await expect(candidateButton(page)).toContainText('상태 확인 필요');
  await candidateButton(page).click();
  await expect(map.sheet).toContainText(noticeNo);
  await expect(map.sheet).toContainText('입양됐어요');
  await expect(
    map.sheet.getByRole('link', { name: /에 전화 걸기$/ }),
  ).toHaveAttribute('href', 'tel:00000000000');

  await map.sheet.getByRole('button', { name: '목록에서 지우기' }).click();
  await expect(map.sheet).toBeHidden();
  await expect(candidateButton(page)).toBeHidden();
  await undoButton(map).click();
  await expect(candidateButton(page)).toBeVisible();
});

test('공고 정보 없이 저장된 예전 후보는 공식 사이트로 안내한다', async ({
  page,
}) => {
  const noticeId = '111111111111111';
  await page.addInitScript((id) => {
    const saved = { verdicts: { [id]: 'candidate' } };
    localStorage.setItem('danyang-map-v1', JSON.stringify(saved));
  }, noticeId);
  const map = new MapPage(page);
  await map.open();

  await candidateButton(page).click();
  await expect(map.sheet).toContainText('저장된 연락처가 없어요');
  await expect(
    map.sheet.getByRole('link', { name: '공식 사이트에서 보기' }),
  ).toHaveAttribute('href', new RegExp(`desertionNo=${noticeId}$`));
});

test('저장이 막힌 브라우저에서는 공고번호를 복사해 두라고 안내한다', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('저장 공간이 없음', 'QuotaExceededError');
    };
  });
  const map = new MapPage(page);
  await map.open();
  await map.searchPlace(CROWDED_TOWN);
  await map.startReview();
  await map.answer('우리 아이 같아요');
  await expect(map.sheet).toContainText(
    '이 브라우저에서는 저장되지 않아요. 공고번호를 복사해 두세요',
  );
});

test('카드를 닫았다가 다시 열면 보던 공고부터 이어서 본다', async ({ map }) => {
  await map.searchPlace(CROWDED_TOWN);
  const count = await map.readCount();
  await map.startReview();
  await nextNoticeButton(map).click();
  await nextNoticeButton(map).click();
  await expect(map.sheetTitle).toContainText(`거리순 3 / ${count}`);
  await map.reload();

  await expect(map.nextButton).toHaveText(`이어서 확인 (3 / ${count})`);
  await map.startReview();
  await expect(map.sheetTitle).toContainText(`거리순 3 / ${count}`);
  await map.sheet.getByRole('button', { name: '이전 공고' }).click();
  await expect(map.sheetTitle).toContainText(`거리순 2 / ${count}`);
  await map.closeSheet();

  await map.speciesButton('강아지').click();
  await expect(map.nextButton).toHaveText('공고 확인하기');
});

test('다른 지역을 보고 돌아와도 신규 공고부터 보여 준다', async ({ page }) => {
  const map = new MapPage(page);
  await hideNewNotices(page);
  await map.open();
  await map.searchPlace(CROWDED_TOWN);
  await page.unroute('**/core.json');
  await map.reload();
  const label = await map.nextButton.innerText();
  const newCount = Number(label.match(/^신규 (\d+)마리 확인$/)[1]);

  await map.searchPlace(TOWN_WITH_CLOSED_NOTICE);
  await map.searchPlace(CROWDED_TOWN);
  await expect(map.nextButton).toHaveText(label);
  await map.startReview();
  await expect(map.sheetTitle).toContainText(`신규 1 / ${newCount}`);
  await map.sheet.locator('.thumbs button').nth(newCount).click();
  await expect(map.sheetTitle).toContainText(`거리순 ${newCount + 1} /`);
});

test('링크로 우리 아이 후보도 전달하고, 받는 쪽의 응답은 바꾸지 않는다', async ({
  map,
  page,
  browser,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  await map.startReview();
  await map.answer('우리 아이 같아요');
  await nextNoticeButton(map).first().click();
  await map.answer('우리 아이 같아요');

  const familyContext = await browser.newContext();
  const familyPage = await familyContext.newPage();
  const familyMap = new MapPage(familyPage);
  await familyMap.open();
  await familyMap.searchPlace(CROWDED_TOWN);
  await familyMap.startReview();
  await familyMap.answer('우리 아이 아니에요');
  await familyMap.closeSheet();
  await familyMap.open(page.url());
  await expect(familyMap.toast).toContainText(
    '링크의 우리 아이 후보 1마리를 추가했어요',
  );
  await expect(candidateButton(familyPage)).toBeVisible();
  await familyContext.close();
});

test('다른 위치의 링크를 열면 전에 표시한 후보를 주소에서 빼고, 되돌리면 다시 담는다', async ({
  map,
  page,
}) => {
  await map.searchPlace(TOWN_WITH_CLOSED_NOTICE);
  const otherFamilyLink = page.url().replace('radius=10', 'radius=5');
  await map.searchPlace(CROWDED_TOWN);
  await map.startReview();
  await map.answer('우리 아이 같아요');
  await map.closeSheet();
  await expect(page).toHaveURL(/candidates=/);
  const ownAddress = page.url();

  await map.open(otherFamilyLink);
  await expect(map.title).toContainText(TOWN_WITH_CLOSED_NOTICE);
  await expect(page).not.toHaveURL(/candidates=/);
  await expect(candidateButton(page)).toBeVisible();
  await undoButton(map).click();
  await expect(page).toHaveURL(ownAddress);
});

test('제외한 공고를 한 마리씩 취소하고, 모두 복원한 뒤에도 되돌릴 수 있다', async ({
  map,
  page,
}) => {
  const rejectedChip = (count) =>
    page.getByRole('button', { name: `제외 ${count}마리` });
  await map.searchPlace(CROWDED_TOWN);
  await map.startReview();
  await map.answerRepeatedly('우리 아이 아니에요', 3);
  await map.closeSheet();

  await rejectedChip(3).click();
  await expect(map.sheetTitle).toContainText('제외 목록 1 / 3');
  await map.answer('제외 취소');
  await nextNoticeButton(map).click();
  await expect(map.sheetTitle).toContainText('제외 목록 2 / 3');

  await map.answer('모두 복원');
  await expect(map.toast).toContainText('제외한 2마리를 모두 복원했어요');
  await undoButton(map).click();
  await expect(rejectedChip(2)).toBeVisible();
});
