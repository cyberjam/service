import { CROWDED_TOWN } from './support/sampleSite.js';
import { expect, test } from './support/test.js';
import { centerOf, drag } from './support/touch.js';

test('동 이름으로 실종 위치를 지정하면 주변 공고를 보여 준다', async ({
  map,
  page,
}) => {
  await map.searchInput.fill(CROWDED_TOWN);
  await expect(map.searchResults.first()).toContainText(CROWDED_TOWN);
  await map.searchInput.press('Enter');

  await expect(map.title).toHaveText(`${CROWDED_TOWN} 반경 10km`);
  await expect(map.nextButton).toHaveText('공고 확인하기');
  expect(await map.readCount()).toBeGreaterThan(0);
  await expect(page.locator('.lost-marker')).toBeVisible();
  await expect(
    page.getByRole('button', { name: '관할 보호소 연락처·대응 방법' }),
  ).toBeVisible();
});

test('찾을 수 없는 이름이면 다시 입력하도록 안내한다', async ({ map }) => {
  await map.searchInput.fill('없는지명');
  await expect(map.resultList).toContainText('검색 결과가 없어요');
});

test('같은 이름이 여러 곳이면 한 번 더 묻는다', async ({ map }) => {
  await map.searchInput.fill('신사동');
  await expect(map.searchResults.first()).toBeVisible();
  await map.searchInput.press('Enter');
  await expect(map.resultList).toContainText('동일한 지명이 여러 곳에 있어요');

  await map.searchInput.press('Enter');
  await expect(map.title).toHaveText(/^신사동 반경/);
});

test('동물 종류와 실종일을 고르면 해당하는 공고만 남는다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  const totalCount = await map.readCount();
  await expect(page.getByText('동물 종류와 실종일을 선택하세요')).toBeVisible();

  await map.speciesButton('강아지').click();
  await expect(map.speciesButton('강아지')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const dogCount = await map.readCount();
  expect(dogCount).toBeLessThan(totalCount);

  await map.selectLostDay(5);
  await expect(page.locator('#lost-day')).toHaveText(/^\s*\d+\/\d+ 실종/);
  await expect(page.locator('#condition-question')).toBeHidden();
  expect(await map.readCount()).toBeLessThan(dogCount);
});

test('반경을 바꿀 수 있다', async ({ map }) => {
  await map.searchPlace(CROWDED_TOWN);
  await map.radiusButton(30).click();
  await expect(map.radiusButton(30)).toHaveAttribute('aria-pressed', 'true');
  await expect(map.title).toHaveText(`${CROWDED_TOWN} 반경 30km`);
});

test('버튼으로 지도를 확대하고 축소할 수 있다', async ({ map, page }) => {
  await map.searchPlace(CROWDED_TOWN);
  const initialWidth = await map.readSearchAreaWidth();
  await page.getByRole('button', { name: '지도 확대' }).click();
  expect(await map.readSearchAreaWidth()).toBeGreaterThan(initialWidth);
  await page.getByRole('button', { name: '지도 축소' }).click();
  expect(await map.readSearchAreaWidth()).toBeCloseTo(initialWidth, 0);
});

test('실종 위치를 초기화하고 되돌릴 수 있다', async ({ map, page }) => {
  await map.searchPlace(CROWDED_TOWN);
  await page.getByRole('button', { name: '실종 위치 초기화' }).click();
  await expect(map.title).toHaveText('보호 중인 동물');

  await map.toast.getByRole('button', { name: '되돌리기' }).click();
  await expect(map.title).toContainText(CROWDED_TOWN);
});

test('되돌리기 알림은 다른 버튼을 누르면 사라진다', async ({ map, page }) => {
  await map.searchPlace(CROWDED_TOWN);
  await page.getByRole('button', { name: '실종 위치 초기화' }).click();
  await expect(map.toast).toContainText('되돌리기');
  await map.showFirstDay();
  await expect(map.toast).toBeHidden();
});

test('지도를 오른쪽 클릭해 실종 위치를 지정할 수 있다', async ({
  map,
  page,
}) => {
  await page.mouse.click(60, 400, { button: 'right' });
  await expect(map.title).toHaveText(/근처 반경 \d+km$/);
  await expect(map.toast).toContainText('실종 위치를 지정했어요');
});

test('조건 칩을 옆으로 밀면 가려진 칩이 보인다', async ({ map, page }) => {
  const chips = page.locator('#filter-chips .chip');
  const swipeToEnd = async () => {
    const [x, y] = await centerOf(chips.first());
    const start = [x + 180, y];
    await drag(page, { from: start, to: [start[0] - 280, y] });
    await drag(page, { from: start, to: [start[0] - 280, y] });
    await expect(chips.last()).toBeInViewport({ ratio: 1 });
  };
  await swipeToEnd();
  await map.searchPlace(CROWDED_TOWN);
  await swipeToEnd();
});

test('PC 에서 칩 옆의 빈 자리는 지도로 이어진다', async ({ map, page }) => {
  await map.waitUntilReady();
  await page.setViewportSize({ width: 1280, height: 800 });
  const chips = page.locator('#filter-chips .chip');
  const [, y] = await centerOf(chips.last());
  const isMap = await page.evaluate(
    (top) => document.elementFromPoint(380, top).closest('#map') !== null,
    y,
  );
  expect(isMap).toBe(true);
  await chips.first().click();
});

test('조건을 선택하면 터치 화면에서는 선택창이 다시 열리지 않는다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  const colorSelect = page.getByLabel('색상');
  await colorSelect.focus();
  await colorSelect.selectOption({ label: '흰색' });
  await expect(page.locator('#filter-chips .chip.selected')).toBeVisible();
  // iOS 는 select 에 초점이 가면 선택창을 연다
  await expect(colorSelect).not.toBeFocused();
});
