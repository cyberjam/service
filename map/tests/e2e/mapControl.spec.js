import { CROWDED_TOWN } from './support/sampleSite.js';
import { expect, test } from './support/test.js';
import { centerOf, drag, longPress } from './support/touch.js';

/** 첫 화면과 연남동을 지정한 화면 모두 핀이 없는 자리 */
const EMPTY_SPOT = [60, 400];

/** 검색 반경 원의 왼쪽 위. 지도를 옮기거나 확대하면 달라진다 */
const readMapPosition = async (page) => {
  const { x, y } = await page.locator('path.search-area').boundingBox();
  return [x, y];
};

const distanceFrom = async (page, [x, y]) => {
  const [currentX, currentY] = await readMapPosition(page);
  return Math.hypot(currentX - x, currentY - y);
};

/** 지도를 같은 곳으로 되돌려도 반올림 때문에 생기는 차이(px) */
const ROUNDING = 3;

test('지도를 길게 눌러 실종 위치를 지정하고, 다시 누르면 확인한 뒤에 바꾼다', async ({
  map,
  page,
}) => {
  await map.searchInput.fill('없는지명');
  await expect(map.resultList).toContainText('검색 결과가 없어요');
  await longPress(page, { from: EMPTY_SPOT });
  await expect(map.toast).toContainText('실종 위치를 지정했어요');
  await expect(map.resultList).toBeHidden();
  await expect(map.title).toHaveText(/근처 반경/);

  await map.searchPlace(CROWDED_TOWN);
  await longPress(page, { from: EMPTY_SPOT });
  await expect(map.toast).toContainText('실종 위치를 여기로 변경할까요?');
  await expect(map.title).toContainText(CROWDED_TOWN);

  await map.toast.getByRole('button', { name: '변경' }).click();
  await expect(map.title).not.toContainText(CROWDED_TOWN);
  await map.waitForDoubleTapGuard();
  await map.toast.getByRole('button', { name: '되돌리기' }).click();
  await expect(map.title).toContainText(CROWDED_TOWN);
});

test('누른 채 끌거나 핀을 길게 누르거나 카드가 열려 있으면 실종 위치를 묻지 않는다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  const [x, y] = EMPTY_SPOT;
  await longPress(page, { from: [x, y], to: [x + 80, y] });
  await expect(map.toast).toBeHidden();

  const crowdedPin = map.clusterPin(CROWDED_TOWN, await map.readCount());
  await longPress(page, { from: await centerOf(crowdedPin) });
  await expect(crowdedPin).toHaveCount(0);
  await longPress(page, { from: await centerOf(map.pins.first()) });
  await expect(map.sheet).toBeVisible();

  await longPress(page, { from: [20, 90] });
  await expect(map.sheet).toBeVisible();
  await expect(map.toast).toBeHidden();
});

test('길게 누르는 동안 핀이 바뀌어도 실종 위치를 묻지 않고 그 자리의 핀을 연다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  const initialWidth = await map.readSearchAreaWidth();
  const crowdedPin = map.clusterPin(CROWDED_TOWN, await map.readCount());
  const catButton = map.speciesButton('고양이');
  await longPress(page, {
    from: await centerOf(crowdedPin),
    // 고양이 공고만 묶은 새 핀으로 바뀐다
    onTouched: () => catButton.dispatchEvent('click'),
  });
  await expect
    .poll(() => map.readSearchAreaWidth())
    .toBeGreaterThan(initialWidth * 1.3);
  await expect(map.toast).toBeHidden();
});

test('묶인 핀을 누르면 나뉜 핀이 가리지 않게 확대하고, 뒤로 가면 보던 지도로 돌아간다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  const start = await readMapPosition(page);
  await map.clusterPin(CROWDED_TOWN, await map.readCount()).click();

  const chips = await page.locator('#filter-chips .chip').first().boundingBox();
  const panel = await page.locator('#status-panel').boundingBox();
  const pins = await map.pins.all();
  const boxes = await Promise.all(pins.map((pin) => pin.boundingBox()));
  expect(boxes.length).toBeGreaterThan(1);
  boxes.forEach(({ y, height }) => {
    expect(y).toBeGreaterThan(chips.y + chips.height);
    expect(y + height).toBeLessThan(panel.y);
  });

  await page.goBack();
  await expect(map.title).toContainText(CROWDED_TOWN);
  expect(await distanceFrom(page, start)).toBeLessThan(ROUNDING);
});

test('묶인 핀을 눌러 확대한 만큼 직접 축소한 뒤에는 뒤로 가도 지도를 옮기지 않는다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  await map.clusterPin(CROWDED_TOWN, await map.readCount()).click();
  await page
    .getByRole('button', { name: '지도 축소' })
    .evaluate((button) =>
      Array.from({ length: 5 }).forEach(() => button.click()),
    );
  await page.evaluate(() => window.history.back());
  await page.waitForURL('about:blank');
});

test('휴대폰을 돌리면 실종 위치가 현황판에 가리지 않게 다시 맞춘다', async ({
  map,
  page,
}) => {
  const { width, height } = page.viewportSize();
  await map.searchPlace(CROWDED_TOWN);
  await page.setViewportSize({ width: height, height: width });

  const panel = await page.locator('#status-panel').boundingBox();
  await expect
    .poll(async () => (await readMapPosition(page))[0])
    .toBeGreaterThan(panel.x + panel.width);
});

test('확대해서 보다가 휴대폰을 돌려도 확대한 상태를 유지한다', async ({
  map,
  page,
}) => {
  const { width, height } = page.viewportSize();
  await map.searchPlace(CROWDED_TOWN);
  const zoomIn = page.getByRole('button', { name: '지도 확대' });
  await zoomIn.click();
  await zoomIn.click();
  const zoomedWidth = await map.readSearchAreaWidth();
  await page.setViewportSize({ width: height, height: width });
  await page.waitForTimeout(500);
  const turnedWidth = await map.readSearchAreaWidth();
  expect(Math.abs(turnedWidth - zoomedWidth)).toBeLessThan(5);
});

test('핀을 눌러 연 카드는 그 공고만 보여 주고, 닫으면 보던 지도로 돌아간다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  await map.clusterPin(CROWDED_TOWN, await map.readCount()).click();
  const start = await readMapPosition(page);

  await map.pins.first().click();
  await expect(map.sheetTitle).not.toContainText('1 /');
  expect(await distanceFrom(page, start)).toBeGreaterThan(ROUNDING);
  await map.answer('보류');
  await expect(map.sheet).toBeHidden();
  expect(await distanceFrom(page, start)).toBeLessThan(ROUNDING);

  // 카드를 연 채 직접 움직인 지도는 그대로 둔다
  await map.pins.first().click();
  await drag(page, { from: [200, 100], to: [120, 100] });
  await map.closeSheet();
  expect(await distanceFrom(page, start)).toBeGreaterThan(ROUNDING);
});

test('재생 중에 지도를 확대하면 모든 공고를 표시하고, 날짜를 골랐으면 전체 보기로 돌아간다', async ({
  map,
  page,
}) => {
  const totalCount = await map.readCount();
  const days = page.getByRole('slider', { name: '날짜 선택' });
  await page.getByRole('button', { name: '최근 2주 공고 재생' }).click();
  await expect(days).toBeVisible();
  await page.getByRole('button', { name: '지도 확대' }).click();
  await expect(days).toBeHidden();
  expect(await map.readCount()).toBe(totalCount);

  await map.showFirstDay();
  expect(await map.readCount()).toBeLessThan(totalCount);
  await page.getByRole('button', { name: '전체 보기' }).click();
  await expect(days).toBeHidden();
  expect(await map.readCount()).toBe(totalCount);
});
