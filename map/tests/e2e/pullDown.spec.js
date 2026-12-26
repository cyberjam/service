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

test('카드의 제목을 잡고 빠르게 쓸어내리면 닫힌다', async ({ map, page }) => {
  await map.startReview();
  const pull = downFrom(await centerOf(map.sheetTitle), SHORT_PULL);
  await drag(page, { ...pull, durationMs: FLICK_MS });
  await expect(map.sheet).toBeHidden();
});

test('천천히 조금 내렸다가 놓으면 제자리로 돌아간다', async ({ map, page }) => {
  await map.startReview();
  const top = await topOf(map.sheet);
  const pull = downFrom(await centerOf(map.sheetTitle), SHORT_PULL);
  await drag(page, { ...pull, durationMs: SLOW_MS });
  await expect.poll(() => topOf(map.sheet)).toBe(top);
});

test('위에 더 볼 내용이 있으면 닫지 않고 맨 위로 스크롤한다', async ({
  map,
  page,
}) => {
  await map.startReview();
  const body = page.locator('.sheet-body');
  await body.evaluate((node) => node.scrollBy(0, 100));
  const pull = downFrom(await centerOf(body), LONG_PULL);
  await drag(page, { ...pull, durationMs: SLOW_MS });
  await expect.poll(() => body.evaluate((node) => node.scrollTop)).toBe(0);
  await expect(map.sheet).toBeVisible();
});

test('크게 본 사진을 쓸어내리면 사진만 닫힌다', async ({ map, page }) => {
  await map.startReview();
  const photo = await enlargePhoto(map);
  const pull = downFrom(await centerOf(photo), LONG_PULL);
  await drag(page, { ...pull, durationMs: SLOW_MS });
  await expect(photo).toBeHidden();
  await expect(map.sheet).toBeVisible();
});

test('쓸어내리는 사이에 사진이 로드되어도 닫힌다', async ({ map, page }) => {
  const releasePhotos = await holdResponse(page, '**/photo/*-1.webp');
  await map.startReview();
  const loadingMessage = map.sheet.getByText('사진 로딩 중…').first();
  const { from, to } = downFrom(await centerOf(loadingMessage), LONG_PULL);
  const onTouched = async () => {
    releasePhotos();
    await expect(loadingMessage).toBeHidden();
  };
  await moveFingers(page, {
    from: [from],
    to: [to],
    durationMs: SLOW_MS,
    onTouched,
  });
  await expect(map.sheet).toBeHidden();
});
