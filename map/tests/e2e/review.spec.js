import { CROWDED_TOWN } from './support/sampleSite.js';
import { expect, test } from './support/test.js';

test.beforeEach(async ({ map }) => {
  await map.searchPlace(CROWDED_TOWN);
  await map.selectSpecies('강아지');
});

test('겹친 핀을 누르면 나뉘고, 나뉜 핀을 누르면 카드가 열린다', async ({
  map,
}) => {
  const crowdedPin = map.clusterPin(CROWDED_TOWN, await map.readCount());
  await crowdedPin.click();
  await expect(crowdedPin).toHaveCount(0);

  await map.pins.first().click();
  await expect(map.sheet).toBeVisible();
  await expect(map.sheetTitle).not.toContainText('거리순');
});

test('카드에 사진, 보호소 연락처, 공고번호를 보여 준다', async ({ map }) => {
  await map.startReview();
  await expect(map.sheetTitle).toContainText('거리순 1 /');
  await expect(map.sheetTitle).toBeFocused();
  await expect(map.sheet.getByText('000-0000-0000')).toBeVisible();
  await expect(map.sheet.getByText(/^예시-/)).toBeVisible();
  await expect(
    map.sheet.getByRole('link', { name: '현재 상태 확인 (공식 사이트)' }),
  ).toHaveAttribute('href', /desertionNo=\d+$/);
});

test('특징을 고르면 공고를 빼지 않고 비슷한 순으로 보여 준다', async ({
  map,
  page,
}) => {
  const count = await map.readCount();
  const chips = page.locator('#filter-chips .chip');
  await map.openPopover('filter-chips');
  const sexSelect = page.getByRole('combobox', { name: '성별' });
  // 전국 공고 수를 적으면 거르는 조건처럼 보인다
  await expect(sexSelect).not.toContainText('(');
  await sexSelect.selectOption('female');

  await expect(chips.first()).toHaveText(/^암컷/);
  await expect(chips.first()).toBeInViewport({ ratio: 1 });
  await expect(map.toast).toHaveText('모든 공고를 비슷한 순으로 보여 드려요');
  expect(await map.readCount()).toBe(count);

  await expect(map.nextButton).toHaveText('비슷한 순 보기');
  await map.startReview();
  await expect(map.sheetTitle).toContainText(`비슷한 순 1 / ${count}`);
});

test('사진을 크게 보고 닫을 수 있다', async ({ map, page }) => {
  await map.startReview();
  const photo = map.sheet.getByRole('button', { name: /사진 크게 보기$/ });
  await expect(photo.first()).toBeVisible();
  await photo.first().click();
  await expect(
    map.sheet.getByRole('button', { name: '사진 닫기' }).first(),
  ).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(photo.first()).toBeVisible();
  await expect(map.sheet).toBeVisible();
});

test('응답하지 않고 다른 공고로 넘길 수 있다', async ({ map }) => {
  await map.startReview();
  await map.sheet.getByRole('button', { name: '다음 공고' }).click();
  await expect(map.sheetTitle).toContainText('2 /');
  await map.sheet.getByRole('button', { name: '이전 공고' }).click();
  await expect(map.sheetTitle).toContainText('1 /');
});

test('카드를 연 채 뒤로 가면 사이트를 떠나지 않고 카드만 닫는다', async ({
  map,
  page,
}) => {
  await map.startReview();
  await page.goBack();
  await expect(map.sheet).toBeHidden();
  await expect(map.title).toContainText(CROWDED_TOWN);
});

test('크게 본 사진에서 뒤로 가면 사진만 닫고, 한 번 더 가면 카드를 닫는다', async ({
  map,
  page,
}) => {
  await map.startReview();
  const enlarge = map.sheet.getByRole('button', { name: /사진 크게 보기$/ });
  await enlarge.first().click();
  await expect(enlarge).toHaveCount(0);
  await page.goBack();
  await expect(enlarge.first()).toBeVisible();
  await expect(map.sheet).toBeVisible();
  await page.goBack();
  await expect(map.sheet).toBeHidden();
  await expect(map.title).toContainText(CROWDED_TOWN);
});

test('카드와 사진을 닫은 뒤 뒤로 가면 이전 페이지로 돌아간다', async ({
  map,
  page,
}) => {
  await map.startReview();
  const photo = map.sheet.getByRole('button', { name: /사진 크게 보기$/ });
  await photo.first().click();
  await page.keyboard.press('Escape');
  await map.closeSheet();
  await page.evaluate(() => window.history.back());
  await page.waitForURL('about:blank');
});

test('카드를 다시 열고 뒤로 가도 그사이 바꾼 조건은 남는다', async ({
  map,
  page,
}) => {
  await map.startReview();
  await map.closeSheet();
  await map.selectRadius(30);
  await map.startReview();
  await map.reload();
  await map.startReview();
  await page.goBack();
  await expect(map.sheet).toBeHidden();
  await expect(map.title).toHaveText(`${CROWDED_TOWN} 반경 30km`);
  await expect(map.toast).toBeHidden();
});

test('아니에요로 응답한 공고는 지도에서 빠지고 제외를 취소할 수 있다', async ({
  map,
  page,
}) => {
  const count = await map.readCount();
  await map.startReview();
  await map.answer('우리 아이 아니에요');
  await expect(map.sheetTitle).toContainText('2 /');
  await map.closeSheet();
  await expect(map.count).toHaveText(`${count - 1}마리 남음`);

  await page.getByRole('button', { name: '제외 1마리' }).click();
  await map.answer('제외 취소');
  await map.closeSheet();
  await expect(map.count).toHaveText(`${count}마리`);
});

test('응답을 되돌릴 수 있다', async ({ map }) => {
  await map.startReview();
  await map.answer('보류');
  await expect(map.sheetTitle).toContainText('2 /');
  await map.sheet.getByRole('button', { name: '되돌리기' }).click();
  await expect(map.sheetTitle).toContainText('1 /');
});

test('같아요로 응답하면 전화할 때 필요한 정보를 안내한다', async ({
  map,
  page,
}) => {
  await map.startReview();
  await map.answer('우리 아이 같아요');
  await expect(map.sheet).toContainText('전화해 공고번호를 알려 주세요');
  await expect(
    map.sheet.getByRole('link', { name: '전화 걸기' }).first(),
  ).toHaveAttribute('href', 'tel:00000000000');

  await map.sheet.getByRole('button', { name: '공고번호 복사' }).click();
  await expect(map.toast).toHaveText('공고번호를 복사했어요');
  expect(await map.readClipboard()).toMatch(/^예시-/);

  await map.sheet.getByRole('button', { name: '우리 아이를 찾았어요' }).click();
  await expect(map.sheet).toContainText('다행이에요');

  await map.closeSheet();
  await expect(
    page.getByRole('button', { name: '우리 아이 후보 1마리' }),
  ).toBeVisible();
});

test('마지막 후보에서 같은 자리를 다시 눌러도 후보로 남는다', async ({
  map,
  page,
}) => {
  const footer = page.locator('.sheet-footer');
  const nextButton = footer.getByRole('button', { name: '다음 공고' });
  const showNext = async () => {
    await map.waitForDoubleTapGuard();
    await nextButton.click();
  };
  await map.startReview();
  await map.answer('우리 아이 같아요');
  await showNext();
  await map.answer('우리 아이 같아요');
  await map.closeSheet();

  await page.getByRole('button', { name: '우리 아이 후보 2마리' }).click();
  await showNext();
  await expect(map.sheetTitle).toContainText('우리 아이 후보 2 / 2');
  await map.waitForDoubleTapGuard();
  await footer.getByRole('button', { name: '마치기' }).click();
  await expect(map.sheet).toBeHidden();
  await expect(
    page.getByRole('button', { name: '우리 아이 후보 2마리' }),
  ).toBeVisible();
});

test('모든 공고에 응답하면 확인 완료와 대응 방법을 보여 준다', async ({
  map,
}) => {
  const count = await map.readCount();
  await map.startReview();
  await map.answer('보류');
  await map.answerRepeatedly('우리 아이 아니에요', count - 1);

  await expect(map.sheetTitle).toHaveText('확인 완료');
  await expect(map.sheet).toContainText(`${count}마리를 모두 확인했어요`);
  await expect(map.sheet).toContainText('실종 대응 방법');
  await expect(
    map.sheet.getByRole('link', { name: /예시 보호소에 전화 걸기$/ }).first(),
  ).toBeVisible();

  await map.sheet
    .getByRole('button', { name: '보류한 1마리 다시 보기' })
    .click();
  await expect(map.sheetTitle).toContainText('보류 목록');
});
