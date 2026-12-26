import { MapPage } from './support/mapPage.js';
import { CROWDED_TOWN } from './support/sampleSite.js';
import { expect, test } from './support/test.js';

/** iOS 에만 있는 navigator.standalone 을 흉내 낸다. 홈 화면에서 열었을 때만 true 다 */
const pretendIos = (page, { isHomeScreenApp }) =>
  page.addInitScript((standalone) => {
    Object.defineProperty(navigator, 'standalone', { value: standalone });
  }, isHomeScreenApp);

const countManifestLinks = (page) =>
  page.locator('link[rel="manifest"]').count();

test('안드로이드에는 앱 이름과 아이콘을 담은 매니페스트를 준다', async ({
  map,
  page,
}) => {
  await expect(map.title).toBeVisible();
  expect(await countManifestLinks(page)).toBe(1);
  const app = await page.evaluate(async () => {
    const { href } = document.querySelector('link[rel="manifest"]');
    const manifest = await (await fetch(href)).json();
    const icons = manifest.icons.map(({ src }) => fetch(new URL(src, href)));
    return {
      name: manifest.name,
      shortName: manifest.short_name,
      iconStatuses: (await Promise.all(icons)).map(({ status }) => status),
    };
  });
  expect(app).toEqual({
    name: '구해줘 댕냥쓰',
    shortName: '구해줘 댕냥쓰',
    iconStatuses: [200, 200, 200],
  });
});

test('iOS 에서는 실종 조건이 담긴 주소로 추가되도록 매니페스트를 뺀다', async ({
  page,
}) => {
  await pretendIos(page, { isHomeScreenApp: false });
  const map = new MapPage(page);
  await map.open();
  expect(await countManifestLinks(page)).toBe(0);
  await page.getByRole('button', { name: '지도 정보' }).click();
  await expect(page.getByRole('dialog')).toContainText(
    '브라우저의 공유 버튼을 누르고 ‘홈 화면에 추가’를 선택하세요',
  );
});

test('iOS 홈 화면 앱은 추가할 때의 주소보다 나중에 바꾼 실종 조건을 따른다', async ({
  page,
}) => {
  await pretendIos(page, { isHomeScreenApp: true });
  const map = new MapPage(page);
  await map.open();
  await map.searchPlace(CROWDED_TOWN);
  const launchUrl = page.url();
  await map.speciesButton('강아지').click();
  await map.radiusButton(5).click();

  await page.goto('about:blank');
  await map.open(launchUrl);
  await expect(map.title).toHaveText(`${CROWDED_TOWN} 반경 5km`);
  await expect(map.speciesButton('강아지')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
