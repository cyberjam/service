import { expect } from '@playwright/test';

import { addDays, today } from '../../../site/static/js/domain/dates.js';

/** 카드가 나타난 직후의 누름은 두 번 누른 것으로 보고 무시된다(noticeCard.js) */
const DOUBLE_TAP_GUARD_MS = 600;

/** 지도 화면에서 사용자가 하는 동작과 확인하는 내용 */
export class MapPage {
  constructor(page) {
    this.page = page;
    this.searchInput = page.getByRole('combobox', { name: '실종 위치 검색' });
    this.resultList = page.getByRole('listbox', { name: '검색 결과' });
    this.searchResults = this.resultList.getByRole('option');
    this.title = page.locator('#panel-title');
    this.status = page.locator('#panel-status');
    this.count = page.locator('#panel-count');
    this.lostDaySelect = page.getByLabel('실종일', { exact: true });
    /** 상황에 따라 '공고 확인하기', '신규 3마리 확인', '대응 방법 보기' 로 바뀐다 */
    this.nextButton = page.locator('#review-button');
    this.toast = page.getByRole('status');
    this.pins = page.locator('.pin');
    this.sheet = page.getByRole('region', { name: '공고 상세' });
    this.sheetTitle = this.sheet.getByRole('heading', { level: 2 });
  }

  async open(path = './') {
    await this.page.goto(path);
    await this.waitUntilReady();
  }

  async reload() {
    await this.page.reload();
    await this.waitUntilReady();
  }

  async waitUntilReady() {
    await expect(this.page.locator('#loading')).toBeHidden();
  }

  /** 검색 결과의 첫 번째 지명을 실종 위치로 지정한다 */
  async searchPlace(name) {
    await this.searchInput.fill(name);
    await this.searchResults.first().click();
    await expect(this.title).toContainText(name);
  }

  /** 한 동네의 공고를 모두 묶은 핀. 이름이 있는 바깥 요소는 크기가 0 이라 안쪽을 쓴다 */
  clusterPin(town, count) {
    const name = `${town} 인근 ${count}마리 보기`;
    return this.page.getByRole('button', { name }).locator('.pin');
  }

  /** 최근 2주 재생에서 가장 오래된 날짜로 옮긴다. 이때 지도에는 공고가 거의 없다 */
  async showFirstDay() {
    await this.page.getByRole('button', { name: '최근 2주 공고 재생' }).click();
    await this.page.getByRole('slider', { name: '날짜 선택' }).press('Home');
  }

  speciesButton(label) {
    return this.page
      .getByRole('group', { name: '동물 종류' })
      .getByRole('button', { name: label });
  }

  radiusButton(radiusKm) {
    return this.page
      .getByRole('group', { name: '검색 반경' })
      .getByRole('button', { name: `${radiusKm}킬로미터`, exact: true });
  }

  /** @param {number} daysAgo  오늘은 0 */
  async selectLostDay(daysAgo) {
    await this.lostDaySelect.selectOption(addDays(today(), -daysAgo));
  }

  /**
   * Leaflet 은 확대 애니메이션이 끝나기 전에 누른 버튼을 무시하므로 끝날 때까지 기다린다.
   * @param {string} name  '지도 확대', '지도 축소'
   */
  async clickZoomButton(name) {
    await this.page.getByRole('button', { name }).click();
    await expect(this.page.locator('.leaflet-zoom-anim')).toHaveCount(0);
  }

  /** 검색 반경을 나타내는 원의 너비. 지도를 확대하면 커진다 */
  async readSearchAreaWidth() {
    const { width } = await this.page.locator('path.search-area').boundingBox();
    return width;
  }

  /** 현황판의 큰 숫자 */
  async readCount() {
    const text = await this.count.innerText();
    return Number(text.replace(/\D/g, ''));
  }

  /** 인근 공고를 카드로 연다 */
  async startReview() {
    await this.nextButton.click();
    await expect(this.sheet).toBeVisible();
  }

  /** @param {string} label  '우리 아이 아니에요', '보류', '우리 아이 같아요' */
  async answer(label) {
    await this.page.waitForTimeout(DOUBLE_TAP_GUARD_MS);
    await this.sheet.getByRole('button', { name: label, exact: true }).click();
  }

  /** 앞의 카드가 바뀐 뒤에 다음 카드에 응답해야 하므로 차례대로 처리한다 */
  async answerRepeatedly(label, times) {
    if (times === 0) return;
    await this.answer(label);
    await this.answerRepeatedly(label, times - 1);
  }

  async closeSheet() {
    await this.sheet.getByRole('button', { name: '닫기' }).click();
    await expect(this.sheet).toBeHidden();
  }

  readClipboard() {
    return this.page.evaluate(() => navigator.clipboard.readText());
  }
}
