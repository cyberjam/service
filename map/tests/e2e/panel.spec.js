import { CROWDED_TOWN } from './support/sampleSite.js';
import { expect, test } from './support/test.js';
import { centerOf, drag, moveFingers } from './support/touch.js';

/** 검색창과 현황판 사이의 지도를 끈다 */
const dragMap = (page) => drag(page, { from: [60, 300], to: [100, 340] });

const isFolded = (map) =>
  map.panelHandle.evaluate((node) => node.ariaExpanded === 'false');

test('지도를 움직이면 현황판을 접고, 누르면 다시 펼친다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  await dragMap(page);
  await expect(map.panelHandle).toHaveAttribute('aria-expanded', 'false');
  await expect(map.title).toBeVisible();
  await expect(map.count).toBeVisible();
  await expect(map.nextButton).toBeVisible();
  await expect(map.status).toBeHidden();
  await expect(map.speciesButton('강아지')).toBeHidden();

  await map.title.click();
  await expect(map.panelHandle).toHaveAttribute('aria-expanded', 'true');
  await expect(map.speciesButton('강아지')).toBeVisible();
  await map.title.click();
  await expect(map.panelHandle).toHaveAttribute('aria-expanded', 'false');
});

test('손잡이를 누르거나 위아래로 밀어 현황판을 접고 펼친다', async ({
  map,
  page,
}) => {
  await map.panelHandle.press('Enter');
  expect(await isFolded(map)).toBe(true);
  await map.panelHandle.press('Enter');
  expect(await isFolded(map)).toBe(false);

  const { x, y } = await map.title.boundingBox();
  await drag(page, { from: [x + 5, y], to: [x + 5, y + 60] });
  await expect(map.panelHandle).toHaveAttribute('aria-expanded', 'false');
  const folded = await map.title.boundingBox();
  await drag(page, {
    from: [x + 5, folded.y + 5],
    to: [x + 5, folded.y - 60],
  });
  await expect(map.panelHandle).toHaveAttribute('aria-expanded', 'true');
});

test('접힌 현황판도 실종 위치를 지정하거나 보류한 공고가 생기면 펼친다', async ({
  map,
  page,
}) => {
  await dragMap(page);
  await expect(map.panelHandle).toHaveAttribute('aria-expanded', 'false');
  await map.searchPlace(CROWDED_TOWN);
  await expect(map.panelHandle).toHaveAttribute('aria-expanded', 'true');

  await dragMap(page);
  await map.startReview();
  await map.answer('우리 아이 아니에요');
  await map.closeSheet();
  await expect(map.panelHandle).toHaveAttribute('aria-expanded', 'false');
  await map.startReview();
  await map.answer('보류');
  await map.closeSheet();
  await expect(
    page.getByRole('button', { name: '보류한 1마리 다시 보기' }),
  ).toBeVisible();
});

test('최근 2주에서 날짜를 골라 보는 동안에는 지도를 움직여도 접지 않는다', async ({
  map,
  page,
}) => {
  await map.showFirstDay();
  await dragMap(page);
  await expect(page.getByRole('slider', { name: '날짜 선택' })).toBeVisible();
});

test('날짜 막대를 옆으로 끌다가 손가락이 아래로 내려가도 현황판을 접지 않는다', async ({
  map,
  page,
}) => {
  await map.showFirstDay();
  const days = page.getByRole('slider', { name: '날짜 선택' });
  const [x, y] = await centerOf(days);
  await drag(page, { from: [x - 80, y], to: [x + 80, y + 45] });
  await expect(days).not.toHaveValue('0');
  await expect(days).toBeVisible();
});

test('보류한 공고는 실종 조건을 바꿔도 다시 볼 수 있다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  await map.startReview();
  await map.answer('보류');
  await map.closeSheet();
  await page.getByRole('button', { name: '실종 위치 초기화' }).click();
  await page.getByRole('button', { name: '보류한 1마리 다시 보기' }).click();
  await expect(map.sheetTitle).toContainText('보류 목록');
});

test.describe('화면을 나눠 써서 높이가 낮을 때', () => {
  test.use({ viewport: { width: 360, height: 380 } });

  test('후보 버튼과 공고 확인 버튼을 누를 수 있다', async ({ map, page }) => {
    await map.searchPlace(CROWDED_TOWN);
    await map.startReview();
    await map.answer('우리 아이 같아요');
    await map.closeSheet();

    await page.getByRole('button', { name: '우리 아이 후보 1마리' }).click();
    await expect(map.sheet).toBeVisible();
    await map.closeSheet();
    await map.startReview();
  });
});

test('접은 현황판과 지도에 손가락을 대고 축소해도 펼치지 않는다', async ({
  map,
  page,
}) => {
  await map.panelHandle.press('Enter');
  const { x, y } = await map.title.boundingBox();
  await moveFingers(page, {
    from: [
      [x + 5, y + 5],
      [x + 5, y - 300],
    ],
    to: [
      [x + 5, y - 60],
      [x + 5, y - 200],
    ],
    durationMs: 200,
  });
  await expect(map.panelHandle).toHaveAttribute('aria-expanded', 'false');
});
