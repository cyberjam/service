import { CROWDED_TOWN } from './support/sampleSite.js';
import { expect, test } from './support/test.js';
import { centerOf, drag, spread } from './support/touch.js';

/** 눌렸는지 몰라 다시 누를 때의 간격 */
const DOUBLE_TAP_GAP_MS = 600;
const FLICK_MS = 80;
const PINCH_MS = 400;
const PC_SIZE = { width: 1280, height: 800 };

const tapPointTwice = async (page, [x, y]) => {
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(DOUBLE_TAP_GAP_MS);
  await page.touchscreen.tap(x, y);
};

/** 화면이 바뀌어도 처음 누른 자리를 다시 누른다 */
const tapTwice = async (page, locator) =>
  tapPointTwice(page, await centerOf(locator));

/** 공고 정보 위에서 손가락을 가로로 moveX, 세로로 moveY 만큼 움직인다 */
const swipeText = async (page, [moveX, moveY], durationMs) => {
  const { x, y, width } = await page.locator('#sheet .profile').boundingBox();
  const from = [x + width * 0.8, y + 20];
  const to = [from[0] + moveX, from[1] + moveY];
  await drag(page, { from, to, durationMs });
};

/** 화면 전체의 확대 배율과, 그중 보이는 부분의 크기(px) */
const readVisiblePage = (page) =>
  page.evaluate(() => {
    const { scale, width, height } = window.visualViewport;
    return { scale, width, height };
  });

const expectPageScale = (page) =>
  expect.poll(async () => (await readVisiblePage(page)).scale);

/** 카드의 사진 위에서 두 손가락을 벌려 화면 전체를 확대한다 */
const zoomPage = async (page) => {
  const center = await centerOf(page.locator('.photo-viewer'));
  await spread(page, { center, gaps: [60, 180], durationMs: PINCH_MS });
  await expectPageScale(page).toBeGreaterThan(1.2);
  return center;
};

const answerButton = (map, label) =>
  map.sheet.getByRole('button', { name: label, exact: true });

test.beforeEach(async ({ map }) => {
  await map.searchPlace(CROWDED_TOWN);
});

test('버튼을 두 번 눌러도 보지 않은 공고에는 응답하지 않는다', async ({
  map,
  page,
}) => {
  await tapTwice(page, map.nextButton);
  await expect(map.sheetTitle).toContainText('1 /');
  await expect(answerButton(map, '우리 아이 같아요')).toBeVisible();

  await map.answer('보류');
  await page.waitForTimeout(DOUBLE_TAP_GAP_MS);
  await answerButton(map, '보류').tap();
  await expect(map.sheetTitle).toContainText('2 /');
});

test('사진을 두 번 탭해도 크게 본 사진이 바로 닫히지 않는다', async ({
  map,
  page,
}) => {
  await map.startReview();
  await tapTwice(page, page.locator('.photo-viewer'));
  await expect(
    map.sheet.getByRole('button', { name: '사진 닫기' }).first(),
  ).toBeVisible();
});

test('크게 본 사진이 화면을 덮는 동안에는 뒤의 버튼에 포커스를 둘 수 없다', async ({
  map,
  page,
}) => {
  const photo = map.sheet.getByRole('button', { name: /사진 크게 보기$/ });
  const holdButton = answerButton(map, '보류');
  await map.startReview();
  await photo.first().press('Enter');
  await holdButton.focus();
  await expect(holdButton).not.toBeFocused();

  // 넓은 화면에서는 사진 옆의 카드만 계속 쓸 수 있다
  const phoneSize = page.viewportSize();
  const searchInput = page.locator('#search-input');
  await page.setViewportSize(PC_SIZE);
  await searchInput.focus();
  await expect(searchInput).not.toBeFocused();
  await holdButton.focus();
  await expect(holdButton).toBeFocused();

  await page.setViewportSize(phoneSize);
  await expect(holdButton).not.toBeFocused();
  await page.keyboard.press('Escape');
  await holdButton.focus();
  await expect(holdButton).toBeFocused();
});

test('키보드로는 현재 썸네일만 거치고 방향키로 다른 공고를 본다', async ({
  map,
  page,
}) => {
  await map.startReview();
  await page.locator('.thumb[aria-current]').focus();
  await page.keyboard.press('Tab');
  await expect(
    map.sheet.getByRole('button', { name: '다음 공고' }),
  ).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(map.sheetTitle).toContainText('2 /');
});

test('지도를 두 번 탭해 카드를 닫아도 그 자리에 나타난 조건은 열리지 않는다', async ({
  map,
  page,
}) => {
  // 가로로 든 휴대폰에서는 카드를 닫으면 지도를 누른 자리에 조건 칩이 나타난다
  await page.setViewportSize({ width: 900, height: 390 });
  const colorSelect = page.getByLabel('색상', { exact: true });
  const colorPoint = await centerOf(colorSelect);
  await map.startReview();
  await expect(colorSelect).toBeHidden();
  await tapPointTwice(page, colorPoint);
  await expect(map.sheet).toBeHidden();
  await expect(colorSelect).toBeVisible();
  await expect(colorSelect).not.toBeFocused();
});

test('짧게 스와이프하면 공고가 넘어가고 제목부터 읽는다', async ({
  map,
  page,
}) => {
  await map.startReview();
  await swipeText(page, [-45, 20]);
  await expect(map.sheetTitle).toContainText('2 /');
  await expect(map.sheetTitle).toBeFocused();
  await expect(map.sheetTitle).toHaveAccessibleName(/고양이 · 검정색/);
});

test('비스듬히 스크롤해도 공고가 넘어가지 않는다', async ({ map, page }) => {
  await map.startReview();
  await swipeText(page, [-90, -140]);
  const body = page.locator('.sheet-body');
  await expect
    .poll(() => body.evaluate((node) => node.scrollTop))
    .toBeGreaterThan(50);
  await expect(map.sheetTitle).toContainText('1 /');
});

test('빠르게 스와이프한 직후에도 응답할 수 있다', async ({ map, page }) => {
  await map.startReview();
  await swipeText(page, [-300, 0], FLICK_MS);
  await expect(map.sheetTitle).toContainText('2 /');
  await page.waitForTimeout(DOUBLE_TAP_GAP_MS);
  await answerButton(map, '우리 아이 아니에요').tap();
  await expect(map.sheetTitle).toContainText('3 /');
});

test('두 손가락으로 확대한 동안에는 스와이프해도 공고가 넘어가지 않는다', async ({
  map,
  page,
}) => {
  await map.startReview();
  await swipeText(page, [-80, 0]);
  await expect(map.sheetTitle).toContainText('2 /');

  const [x, y] = await zoomPage(page);
  await drag(page, { from: [x + 60, y], to: [x - 60, y] });
  await expect(map.sheetTitle).toContainText('2 /');
});

test('사진을 확대한 채 카드를 닫아도 지도에서 오므려 화면을 되돌릴 수 있다', async ({
  map,
  page,
}) => {
  await map.startReview();
  await zoomPage(page);
  await page.keyboard.press('Escape');
  await expect(map.sheet).toBeHidden();

  // 확대된 동안에는 보이는 부분의 왼쪽 위를 기준으로 터치 위치를 정한다
  const { width, height } = await readVisiblePage(page);
  await spread(page, {
    center: [width / 2, height / 2],
    gaps: [width * 0.9, width * 0.1],
    durationMs: PINCH_MS,
  });
  await expectPageScale(page).toBeLessThan(1.1);
});

test('마지막 공고에서 더 넘기면 알려 주고, 답하면 답하지 않은 공고로 돌아간다', async ({
  map,
  page,
}) => {
  const count = await map.readCount();
  await map.startReview();
  await page.locator('.thumb').last().click();
  await swipeText(page, [-80, 0]);
  await expect(map.toast).toHaveText(
    `마지막 공고예요. 답하지 않은 공고가 ${count}건 있어요`,
  );

  await map.answer('보류');
  await expect(map.toast).toHaveText('답하지 않은 공고를 다시 보여 드려요');
  await expect(map.sheetTitle).toContainText('1 /');
});

test.describe('화면을 200% 로 확대했을 때', () => {
  test.use({ viewport: { width: 180, height: 370 } });

  test('사진을 크게 보고 보호소에 전화할 수 있다', async ({ map, page }) => {
    await map.startReview();
    await page.locator('.photo-viewer').tap();
    await page.keyboard.press('Escape');
    await map.answer('우리 아이 같아요');
    const callBox = page.locator('.call-box');
    await expect(callBox.locator('strong')).toBeInViewport({ ratio: 1 });
    await callBox.getByRole('link', { name: '전화 걸기' }).click({
      trial: true,
    });
  });
});
