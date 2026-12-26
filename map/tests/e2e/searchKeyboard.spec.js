import { expect, test } from './support/test.js';

/** 한글 입력기로 조합하는 중의 입력을 흉내 낸다 */
const compose = (input, text) =>
  input.evaluate((node, value) => {
    node.focus();
    Object.assign(node, { value });
    const options = { bubbles: true, isComposing: true };
    node.dispatchEvent(new InputEvent('input', options));
  }, text);

test('방향키로 옮긴 검색 결과를 Enter 로 선택한다', async ({ map }) => {
  await map.searchInput.fill('강남');
  const [first, second] = [0, 1].map((index) => map.searchResults.nth(index));
  await expect(first).toHaveAttribute('aria-selected', 'true');
  const name = await second.locator('b').innerText();

  await map.searchInput.press('ArrowDown');
  await expect(second).toHaveAttribute('aria-selected', 'true');
  await expect(first).toHaveAttribute('aria-selected', 'false');
  await expect(map.searchInput).toHaveAttribute(
    'aria-activedescendant',
    'search-result-1',
  );

  await map.searchInput.press('Enter');
  await expect(map.title).toContainText(name);
  await expect(map.searchInput).toHaveAttribute('aria-expanded', 'false');
});

test('Escape 를 누르면 검색을 취소하고 지정된 위치를 다시 표시한다', async ({
  map,
}) => {
  await map.searchPlace('연남동');
  await map.searchInput.fill('강남');
  await expect(map.resultList).toBeVisible();
  await map.searchInput.press('Escape');
  await expect(map.resultList).toBeHidden();
  await expect(map.searchInput).toHaveValue('연남동 (서울 마포구)');
});

test('한글을 조합하는 중에는 결과가 없어도 입력이 멈춘 뒤에 안내한다', async ({
  map,
}) => {
  await map.searchInput.fill('연남동');
  await expect(map.searchResults.first()).toBeVisible();
  await compose(map.searchInput, '갸냐댜');
  await expect(map.resultList).toContainText('검색 중…');
  await expect(map.resultList).toContainText('검색 결과가 없어요');
});

test('화면 낭독기에 검색 결과를 알리고, 선택하면 현황판 제목으로 포커스를 옮긴다', async ({
  map,
  page,
}) => {
  const announcement = page.getByRole('status').filter({ hasText: '검색' });
  await map.searchInput.fill('없는지명');
  await expect(announcement).toHaveText(/^검색 결과가 없어요/);
  await map.searchInput.fill('중앙동');
  await expect(announcement).toHaveText(/^검색 결과 8곳\. 더 있어요/);
  await map.searchInput.fill('연남동');
  await expect(announcement).toHaveText('검색 결과 1곳.');

  await map.searchInput.press('Enter');
  await expect(map.title).toBeFocused();
  await expect(announcement).toHaveCount(0);
});
