import { holdResponse } from './support/holdResponse.js';
import { CROWDED_TOWN } from './support/sampleSite.js';
import { expect, test } from './support/test.js';
import { centerOf, drag, moveFingers } from './support/touch.js';

/** 카드 높이의 4분의 1보다 짧지만, 빠르게 쓸어내리면 닫히는 거리(px) */
const SHORT_PULL = 100;
const LONG_PULL = 300;
const FLICK_MS = 100;
const SLOW_MS = 800;

const downFrom = ([x, y], distance) => ({
  from: [x, y],
  to: [x, y + distance],
});

const topOf = async (locator) => (await locator.boundingBox()).y;

/** 놓으면 닫힐 만큼 천천히 내린다. onTouched 와 onMoved 는 moveFingers 에 전달한다 */
const pullSlowly = async (page, locator, handlers) => {
  const { from, to } = downFrom(await centerOf(locator), LONG_PULL);
  const path = { from: [from], to: [to], durationMs: SLOW_MS };
  await moveFingers(page, { ...path, ...handlers });
};

const enlargePhoto = async (map) => {
  await map.sheet
    .getByRole('button', { name: /사진 크게 보기$/ })
    .first()
    .tap();
  const closeButton = map.sheet.getByRole('button', { name: '사진 닫기' });
  await expect(closeButton.first()).toBeVisible();
  return closeButton.first();
};

test.beforeEach(async ({ map }) => {
  await map.searchPlace(CROWDED_TOWN);
});

test('카드의 제목을 잡고 빠르게 쓸어내리면 닫히고, 다시 열면 제자리에 나타난다', async ({
  map,
  page,
}) => {
  await map.startReview();
  const top = await topOf(map.sheet);
  const pull = downFrom(await centerOf(map.sheetTitle), SHORT_PULL);
  await drag(page, { ...pull, durationMs: FLICK_MS });
  await expect(map.sheet).toBeHidden();

  await map.waitForDoubleTapGuard();
  await map.startReview();
  expect(await topOf(map.sheet)).toBe(top);
});

test('천천히 조금 내렸다가 놓으면 제자리로 돌아가고, 사진은 화면 전체로 커진다', async ({
  map,
  page,
}) => {
  await map.startReview();
  const top = await topOf(map.sheet);
  const pull = downFrom(await centerOf(map.sheetTitle), SHORT_PULL);
  await drag(page, { ...pull, durationMs: SLOW_MS });
  await expect.poll(() => topOf(map.sheet)).toBe(top);

  await enlargePhoto(map);
  const photo = await page.locator('.photo-viewer').boundingBox();
  expect(photo).toEqual({ x: 0, y: 0, ...page.viewportSize() });
});

test('위에 더 볼 내용이 있으면 닫지 않고 맨 위로 스크롤한다', async ({
  map,
  page,
}) => {
  await map.startReview();
  const body = page.locator('.sheet-body');
  await body.evaluate((node) => node.scrollBy(0, 100));
  await pullSlowly(page, body);
  await expect.poll(() => body.evaluate((node) => node.scrollTop)).toBe(0);
  await expect(map.sheet).toBeVisible();
});

test('크게 본 사진을 쓸어내리면 사진만 닫힌다', async ({ map, page }) => {
  await map.startReview();
  const photo = await enlargePhoto(map);
  await pullSlowly(page, photo);
  await expect(photo).toBeHidden();
  await expect(map.sheet).toBeVisible();
});

test('쓸어내리는 사이에 사진이 로드되어도 닫힌다', async ({ map, page }) => {
  const releasePhotos = await holdResponse(page, '**/photo/*-1.webp');
  await map.startReview();
  const loadingMessage = map.sheet.getByText('사진 로딩 중…').first();
  const onTouched = async () => {
    releasePhotos();
    await expect(loadingMessage).toBeHidden();
  };
  await pullSlowly(page, loadingMessage, { onTouched });
  await expect(map.sheet).toBeHidden();
});

test('손가락이 닿은 줄이 지워져도 쓸어내려 닫을 수 있다', async ({
  map,
  page,
}) => {
  const releaseMoreRecords = await holdResponse(page, '**/more.json');
  await page
    .getByRole('button', { name: '관할 보호소 연락처·대응 방법' })
    .click();
  const loadingRow = map.sheet.getByText('연락처 조회 중…').first();
  const onTouched = async () => {
    releaseMoreRecords();
    await expect(loadingRow).toBeHidden();
  };
  await pullSlowly(page, loadingRow, { onTouched });
  await expect(map.sheet).toBeHidden();
});

test('쓸어내리는 사이에 다른 손가락이 닿으면 제자리로 돌아간다', async ({
  map,
  page,
}) => {
  await map.startReview();
  const top = await topOf(map.sheet);
  const onMoved = async (touch) => {
    expect(await topOf(map.sheet)).toBe(top + LONG_PULL);
    const [x, y] = await centerOf(map.sheetTitle);
    await touch([
      [x, y],
      [x + 80, y],
    ]);
    await expect.poll(() => topOf(map.sheet)).toBe(top);
  };
  await pullSlowly(page, map.sheetTitle, { onMoved });
  expect(await topOf(map.sheet)).toBe(top);
});

test('쓸어내리는 사이에 뒤로 가서 닫고 다시 열어도 제자리에 나타난다', async ({
  map,
  page,
}) => {
  await map.startReview();
  const top = await topOf(map.sheet);
  const onMoved = async () => {
    await page.goBack();
    await expect(map.sheet).toBeHidden();
    // 두 번 탭 방지와 관계없이 바로 연다
    await map.nextButton.dispatchEvent('click');
    await expect(map.sheet).toBeVisible();
  };
  await pullSlowly(page, map.sheetTitle, { onMoved });
  expect(await topOf(map.sheet)).toBe(top);
});

test('내리다가 위로 되돌리며 놓으면 닫히지 않는다', async ({ map, page }) => {
  await map.startReview();
  const top = await topOf(map.sheet);
  const [x, y] = await centerOf(map.sheetTitle);
  const session = await page.context().newCDPSession(page);
  const send = (type, points) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  await send('touchStart', [{ x, y }]);
  await send('touchMove', [{ x, y: y + LONG_PULL / 2 }]);
  await send('touchMove', [{ x, y: y + LONG_PULL }]);
  await send('touchMove', [{ x, y: y + LONG_PULL / 2 }]);
  await send('touchEnd', []);
  await expect.poll(() => topOf(map.sheet)).toBe(top);
});

test('넓은 화면에서 사진을 크게 보는 동안에는 옆의 카드를 쓸어내려도 움직이지 않는다', async ({
  map,
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await map.startReview();
  const photo = await enlargePhoto(map);
  const top = await topOf(map.sheet);
  const onMoved = async () => expect(await topOf(map.sheet)).toBe(top);
  await pullSlowly(page, map.sheetTitle, { onMoved });
  await expect(photo).toBeVisible();
});
