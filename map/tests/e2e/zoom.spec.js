import { CROWDED_TOWN } from './support/sampleSite.js';
import { expect, test } from './support/test.js';
import { moveFingers } from './support/touch.js';

/** 타일을 새로 받아 바꾸는 동안까지 확대가 이어지게 천천히 벌린다 */
const SLOW_PINCH_MS = 1600;
const QUICK_MOVE_MS = 200;
/** 확대와 이동이 모두 끝나는 시간 */
const ZOOM_SETTLE_MS = 1500;
/** 지도 출처는 5초 뒤 접힌다 */
const CREDIT_TIMEOUT_MS = 8000;

/** 다른 테스트와 달리 확대되는 움직임을 보여 준다 */
const animatedTest = test.extend({
  contextOptions: { reducedMotion: 'no-preference' },
});

const zoomButton = (page, label) => page.getByRole('button', { name: label });

const centerOf = async (locator) => {
  const { x, y, width, height } = await locator.boundingBox();
  return [x + width / 2, y + height / 2];
};

/** 가로로 나란히 댄 두 손가락의 간격(px)을 gaps 의 첫 값에서 끝 값으로 벌린다 */
const spread = (page, { center: [x, y], gaps, durationMs }) => {
  const [from, to] = gaps.map((gap) => [
    [x - gap / 2, y],
    [x + gap / 2, y],
  ]);
  return moveFingers(page, { from, to, durationMs });
};

const expectSearchAreaWider = (map, width) =>
  expect.poll(() => map.readSearchAreaWidth()).toBeGreaterThan(width);

test.beforeEach(({ map }) => map.waitUntilReady());

test('첫 화면에서 천천히 벌려도 확대가 끝까지 이어진다', async ({ page }) => {
  await spread(page, {
    center: [195, 300],
    gaps: [90, 270],
    durationMs: SLOW_PINCH_MS,
  });
  // 확대가 도중에 멈추면 숨긴 지명이 돌아오지 않는다
  await expect(page.locator('.names-canvas')).toBeVisible();
});

test('확대 버튼을 여러 번 눌러도 실종 위치가 제자리에 있다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  const marker = page.locator('.lost-marker');
  const [x, y] = await centerOf(marker);
  const initialWidth = await map.readSearchAreaWidth();
  const zoomIn = zoomButton(page, '지도 확대');
  await zoomIn.click();
  await zoomIn.click();
  await expectSearchAreaWider(map, initialWidth * 3);

  const [zoomedX, zoomedY] = await centerOf(marker);
  expect(Math.hypot(zoomedX - x, zoomedY - y)).toBeLessThan(12);
});

animatedTest(
  '확대 버튼을 빠르게 세 번 누르면 세 번 다 확대된다',
  async ({ map, page }) => {
    await map.searchPlace(CROWDED_TOWN);
    await page.waitForTimeout(ZOOM_SETTLE_MS);
    const initialWidth = await map.readSearchAreaWidth();
    // Leaflet 은 다음 프레임에 확대를 시작한다. 시작하기 전에 두 번, 시작한 직후에 한 번 누른다
    await zoomButton(page, '지도 확대').evaluate((button) => {
      button.click();
      button.click();
      requestAnimationFrame(() => button.click());
    });
    await expectSearchAreaWider(map, initialWidth * 5);
  },
);

animatedTest(
  '확대와 축소를 빠르게 이어서 누르면 원래 배율로 돌아온다',
  async ({ map, page }) => {
    await map.searchPlace(CROWDED_TOWN);
    await page.waitForTimeout(ZOOM_SETTLE_MS);
    const initialWidth = await map.readSearchAreaWidth();
    const zoomIn = await zoomButton(page, '지도 확대').elementHandle();
    await zoomButton(page, '지도 축소').evaluate((zoomOut, button) => {
      button.click();
      zoomOut.click();
    }, zoomIn);
    await page.waitForTimeout(ZOOM_SETTLE_MS);
    expect(await map.readSearchAreaWidth()).toBeCloseTo(initialWidth, 0);
  },
);

animatedTest(
  '묶음 핀을 누르면 여러 단계를 확대해도 움직임이 보인다',
  async ({ map }) => {
    // 적게 모인 핀일수록 나눌 때 많이 확대한다
    const smallCluster = map.pins.filter({ hasText: /^[23]$/ }).first();
    const isAnimated = await smallCluster.evaluate(async (pin) => {
      pin.click();
      await new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });
      return document.querySelector('.leaflet-zoom-anim') !== null;
    });
    expect(isAnimated).toBe(true);
  },
);

animatedTest('확대되는 도중에도 지도를 끌 수 있다', async ({ map, page }) => {
  await map.searchPlace(CROWDED_TOWN);
  await page.waitForTimeout(ZOOM_SETTLE_MS);
  const marker = page.locator('.lost-marker');
  const [x, y] = await centerOf(marker);
  await zoomButton(page, '지도 확대').click();
  await moveFingers(page, {
    from: [[x, y]],
    to: [[x, y + 100]],
    durationMs: QUICK_MOVE_MS,
  });
  await page.waitForTimeout(ZOOM_SETTLE_MS);
  const [, draggedY] = await centerOf(marker);
  expect(draggedY - y).toBeGreaterThan(60);
});

animatedTest(
  '두 손가락으로 연달아 벌리면 벌린 만큼 확대된다',
  async ({ map, page }) => {
    await map.searchPlace(CROWDED_TOWN);
    const initialWidth = await map.readSearchAreaWidth();
    const spreadToDouble = {
      center: await centerOf(page.locator('.lost-marker')),
      gaps: [80, 160],
      durationMs: QUICK_MOVE_MS,
    };
    await spread(page, spreadToDouble);
    await spread(page, spreadToDouble);
    await expectSearchAreaWider(map, initialWidth * 3);
  },
);

animatedTest(
  '확대되는 도중에 핀을 눌러도 핀이 카드에 가리지 않는다',
  async ({ map, page }) => {
    await map.searchPlace(CROWDED_TOWN);
    const crowdedPin = map.clusterPin(CROWDED_TOWN, await map.readCount());
    await crowdedPin.click();
    await expect(crowdedPin).toHaveCount(0);
    await page.waitForTimeout(ZOOM_SETTLE_MS);

    await zoomButton(page, '지도 축소').click();
    // click() 은 움직임이 끝날 때까지 기다린다
    await map.pins.last().dispatchEvent('click');
    await page.waitForTimeout(ZOOM_SETTLE_MS);
    const [, pinY] = await centerOf(page.locator('.pin.selected'));
    const { y: sheetTop } = await map.sheet.boundingBox();
    expect(pinY).toBeLessThan(sheetTop);
  },
);

test('두 손가락을 댄 핀이 바뀌어도 다음 확대가 된다', async ({ map, page }) => {
  const fingers = [
    await centerOf(map.pins.first()),
    await centerOf(map.pins.last()),
  ];
  // 강아지와 고양이 핀이 모두 지워진다
  const otherChip = page.getByRole('button', { name: /^그 외 \d+$/ });
  await moveFingers(page, {
    from: fingers,
    to: fingers,
    durationMs: QUICK_MOVE_MS,
    onTouched: () => otherChip.dispatchEvent('click'),
  });

  await map.searchPlace(CROWDED_TOWN);
  const initialWidth = await map.readSearchAreaWidth();
  await spread(page, {
    center: await centerOf(page.locator('.lost-marker')),
    gaps: [80, 160],
    durationMs: QUICK_MOVE_MS,
  });
  await expectSearchAreaWider(map, initialWidth * 1.5);
});

/** iOS 는 지도의 탭을 마우스 클릭으로 알리고, touch-action 을 끈 지도에는 dblclick 을 보내지 않는다 */
const tapLikeIos = (page, [clientX, clientY]) =>
  page.locator('#map').evaluate(
    (node, position) =>
      node.dispatchEvent(
        new PointerEvent('click', {
          ...position,
          bubbles: true,
          detail: 1,
          pointerType: 'mouse',
        }),
      ),
    { clientX, clientY },
  );

test('핀을 누르고 끄는 도중에 사진이 도착해도 지도가 계속 움직인다', async ({
  map,
  page,
}) => {
  let showPhotos;
  const photosArrive = new Promise((resolve) => {
    showPhotos = resolve;
  });
  await page.route('**/face/*.webp', async (route) => {
    await photosArrive;
    await route.continue();
  });
  await map.reload();
  await map.searchPlace(CROWDED_TOWN);
  const marker = page.locator('.lost-marker');
  const pin = map.clusterPin(CROWDED_TOWN, await map.readCount());
  const [x, y] = await centerOf(pin);
  const [, markerY] = await centerOf(marker);
  await expect(pin.locator('.face svg')).toBeVisible();
  await moveFingers(page, {
    from: [[x, y]],
    to: [[x, y - 100]],
    durationMs: SLOW_PINCH_MS,
    onTouched: showPhotos,
  });
  expect(markerY - (await centerOf(marker))[1]).toBeGreaterThan(60);
});

test('iOS 에서도 지도를 더블 탭하면 확대된다', async ({ map, page }) => {
  await map.searchPlace(CROWDED_TOWN);
  const initialWidth = await map.readSearchAreaWidth();
  const position = await centerOf(page.locator('.lost-marker'));
  await tapLikeIos(page, position);
  await tapLikeIos(page, position);
  await expectSearchAreaWider(map, initialWidth * 1.5);
});

test('더 확대할 수 없으면 더블 탭해도 지도가 움직이지 않는다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  const marker = page.locator('.lost-marker');
  // 최대 배율을 넘길 만큼 누른다
  await zoomButton(page, '지도 확대').evaluate((button) =>
    Array.from({ length: 12 }).forEach(() => button.click()),
  );
  const position = await centerOf(marker);
  await tapLikeIos(page, [80, 200]);
  await tapLikeIos(page, [80, 200]);
  expect(await centerOf(marker)).toEqual(position);
});

test('한 손가락이 현황판에 닿아도 확대되고 실종 위치는 그대로다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  const initialWidth = await map.readSearchAreaWidth();
  const title = await map.title.innerText();
  const panel = await page.locator('#status-panel').boundingBox();
  const [x, y] = await centerOf(page.locator('.lost-marker'));
  await moveFingers(page, {
    from: [
      [x, y],
      [x, panel.y + 40],
    ],
    to: [
      [x, y - 80],
      [x, panel.y + 140],
    ],
    durationMs: SLOW_PINCH_MS,
  });
  await expectSearchAreaWider(map, initialWidth);
  await expect(map.title).toHaveText(title);
});

test('버튼으로 확대하면 두 손가락 확대를 한 번만 알려 준다', async ({
  map,
  page,
}) => {
  const zoomIn = zoomButton(page, '지도 확대');
  await zoomIn.click();
  await expect(map.toast).toHaveText('두 손가락으로도 확대·축소돼요');
  await expect(map.toast).toBeHidden();
  await zoomIn.click();
  expect(await map.toast.isVisible()).toBe(false);

  await map.reload();
  await zoomIn.click();
  expect(await map.toast.isVisible()).toBe(false);
});

test('확대 안내가 되돌리기 알림을 가리지 않는다', async ({ map, page }) => {
  await map.searchPlace(CROWDED_TOWN);
  await page.getByRole('button', { name: '실종 위치 초기화' }).click();
  await zoomButton(page, '지도 확대').click();
  await expect(
    map.toast.getByRole('button', { name: '되돌리기' }),
  ).toBeVisible();
});

test('지도 출처는 잠시 뒤 접히고 누르면 다시 보인다', async ({ page }) => {
  const credit = page.locator('#map-credit');
  const link = credit.getByRole('link', { name: 'OpenMapTiles' });
  await expect(link).toBeVisible();
  await expect(link).toBeHidden({ timeout: CREDIT_TIMEOUT_MS });

  await credit.getByLabel('지도 출처').click();
  await expect(link).toBeVisible();
});
