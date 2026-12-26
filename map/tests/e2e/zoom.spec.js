import { holdResponse } from './support/holdResponse.js';
import { CROWDED_TOWN } from './support/sampleSite.js';
import { expect, test } from './support/test.js';
import { centerOf, moveFingers, spread } from './support/touch.js';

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

const expectSearchAreaWider = (map, width) =>
  expect.poll(() => map.readSearchAreaWidth()).toBeGreaterThan(width);

/** 핀을 열어 지도가 움직이는 도중에 닫고, 돌아가는 도중에 다른 핀을 연다 */
const openTwoPinsQuickly = (map) =>
  map.pins.evaluateAll(async (pins) => {
    // 같은 자리를 두 번 누르면 뒤의 것은 무시되므로 실제 위치를 넣는다(doubleTapGuard.js)
    const press = async (node, waitMs) => {
      const { x: clientX, y: clientY } = node.getBoundingClientRect();
      const options = { bubbles: true, clientX, clientY };
      node.dispatchEvent(new MouseEvent('click', options));
      await new Promise((resolve) => {
        setTimeout(resolve, waitMs);
      });
    };
    await press(pins.at(0), 120);
    await press(document.querySelector('#sheet [aria-label="닫기"]'), 60);
    await press(pins.at(-1), 0);
  });

/** 핀이나 조건 칩이 없는 지도 위의 자리. 핀을 누르면 공고가 열린다 */
const findEmptyPoint = (page) =>
  page.evaluate(() => {
    const isMap = ([x, y]) => {
      const node = document.elementFromPoint(x, y);
      return node.closest('#map') && !node.closest('.leaflet-marker-pane');
    };
    const rows = [200, 230, 260, 290, 320];
    const columns = [60, 100, 140, 260, 300];
    return rows.flatMap((y) => columns.map((x) => [x, y])).find(isMap);
  });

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
  await map.pressZoom('지도 확대');
  await map.pressZoom('지도 확대');
  await expectSearchAreaWider(map, initialWidth * 3);

  const [zoomedX, zoomedY] = await centerOf(marker);
  expect(Math.hypot(zoomedX - x, zoomedY - y)).toBeLessThan(12);
});

test('지도를 조금 옮긴 뒤에 확대해도 실종 위치가 화면에 남는다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  const marker = page.locator('.lost-marker');
  const [x, y] = await centerOf(marker);
  await moveFingers(page, {
    from: [[x - 80, y]],
    to: [[x - 60, y + 30]],
    durationMs: QUICK_MOVE_MS,
  });

  const position = await centerOf(marker);
  await map.pressZoom('지도 확대');
  await map.pressZoom('지도 확대');
  const [zoomedX, zoomedY] = await centerOf(marker);
  expect(Math.hypot(zoomedX - position[0], zoomedY - position[1])).toBeLessThan(
    3,
  );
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
  await map.pressZoom('지도 확대');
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

    await map.pressZoom('지도 축소');
    // click() 은 움직임이 끝날 때까지 기다린다
    await map.pins.last().dispatchEvent('click');
    await page.waitForTimeout(ZOOM_SETTLE_MS);
    const [, pinY] = await centerOf(page.locator('.pin.selected'));
    const { y: sheetTop } = await map.sheet.boundingBox();
    expect(pinY).toBeLessThan(sheetTop);
  },
);

animatedTest(
  '지도가 움직이는 도중에 카드를 닫고 다른 핀을 열어도 보던 지도로 돌아간다',
  async ({ map, page }) => {
    await map.searchPlace(CROWDED_TOWN);
    await map.clusterPin(CROWDED_TOWN, await map.readCount()).click();
    // 카드를 열 때 확대하지 않고 옮기기만 할 만큼 미리 확대한다
    await map.pressZoom('지도 확대');
    await page.waitForTimeout(ZOOM_SETTLE_MS);
    const marker = page.locator('.lost-marker');
    const [x, y] = await centerOf(marker);
    await openTwoPinsQuickly(map);
    await page.waitForTimeout(ZOOM_SETTLE_MS);
    await map.closeSheet();
    await page.waitForTimeout(ZOOM_SETTLE_MS);
    const [returnedX, returnedY] = await centerOf(marker);
    expect(Math.hypot(returnedX - x, returnedY - y)).toBeLessThan(3);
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
  const releasePhotos = await holdResponse(page, '**/face/*.webp');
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
    onTouched: releasePhotos,
  });
  expect(markerY - (await centerOf(marker))[1]).toBeGreaterThan(60);
});

test('더블 탭한 손가락을 떼지 않고 끌면 누른 자리를 기준으로 확대·축소된다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  const marker = page.locator('.lost-marker');
  const [x, y] = await findEmptyPoint(page);
  const [markerX, markerY] = await centerOf(marker);
  const initialWidth = await map.readSearchAreaWidth();
  const tapAndDrag = async (distance) => {
    await page.touchscreen.tap(x, y);
    await moveFingers(page, {
      from: [[x, y]],
      to: [[x, y + distance]],
      durationMs: QUICK_MOVE_MS,
    });
  };

  await tapAndDrag(100);
  await expectSearchAreaWider(map, initialWidth * 1.3);
  const zoomedWidth = await map.readSearchAreaWidth();
  const scale = zoomedWidth / initialWidth;
  const [zoomedX, zoomedY] = await centerOf(marker);
  expect(Math.abs(zoomedX - x - (markerX - x) * scale)).toBeLessThan(12);
  expect(Math.abs(zoomedY - y - (markerY - y) * scale)).toBeLessThan(12);

  await page.waitForTimeout(ZOOM_SETTLE_MS);
  await tapAndDrag(-100);
  await expect
    .poll(() => map.readSearchAreaWidth())
    .toBeLessThan(zoomedWidth / 1.3);
});

test('안드로이드에서 두 번째 탭을 누르고 있어도 실종 위치가 지정되지 않는다', async ({
  map,
  page,
}) => {
  const title = await map.title.textContent();
  const [x, y] = await findEmptyPoint(page);
  const client = await page.context().newCDPSession(page);
  const mouse = { x, y, button: 'right', clickCount: 1 };
  await page.touchscreen.tap(x, y);
  await moveFingers(page, {
    from: [[x, y]],
    to: [[x, y]],
    durationMs: QUICK_MOVE_MS,
    // 테스트 브라우저는 길게 눌러도 contextmenu 를 보내지 않아 오른쪽 클릭으로 대신한다
    onTouched: async () => {
      await client.send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        ...mouse,
      });
      await client.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        ...mouse,
      });
    },
  });
  await page.waitForTimeout(ZOOM_SETTLE_MS);
  await expect(map.title).toHaveText(title);
});

test('iOS 에서도 지도를 더블 탭하면 확대된다', async ({ map, page }) => {
  await map.searchPlace(CROWDED_TOWN);
  const initialWidth = await map.readSearchAreaWidth();
  const position = await centerOf(page.locator('.lost-marker'));
  await tapLikeIos(page, position);
  await tapLikeIos(page, position);
  await expectSearchAreaWider(map, initialWidth * 1.5);
});

test('PC 에서 Shift 를 누르고 더블 클릭하면 축소된다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  const initialWidth = await map.readSearchAreaWidth();
  const [x, y] = await centerOf(page.locator('.lost-marker'));
  await page.keyboard.down('Shift');
  await page.mouse.dblclick(x, y);
  await expect
    .poll(() => map.readSearchAreaWidth())
    .toBeLessThan(initialWidth * 0.7);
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
  await map.dismissToast();
  await zoomIn.click();
  expect(await map.toast.isVisible()).toBe(false);

  await map.reload();
  await zoomIn.click();
  expect(await map.toast.isVisible()).toBe(false);
});

test('확대 안내가 되돌리기 알림을 가리지 않는다', async ({ map, page }) => {
  await map.searchPlace(CROWDED_TOWN);
  await page.getByRole('button', { name: '실종 위치 초기화' }).click();
  await map.pressZoom('지도 확대');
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

test('실종 위치를 지정하면 지도 출처를 하단 바 아래에 둔다', async ({
  map,
  page,
}) => {
  await map.searchPlace(CROWDED_TOWN);
  const credit = page.locator('#map-credit');
  const { y, height } = await page.locator('#dock').boundingBox();
  const box = await credit.boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(y + height);
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height);
  const link = credit.getByRole('link', { name: 'OpenMapTiles' });
  await expect(link).toBeHidden({ timeout: 8000 });
  await credit.getByLabel('지도 출처').click();
  await expect(link).toBeVisible();
});
