import { expect, test as base } from '@playwright/test';

import { MapPage } from './mapPage.js';

/** 콘솔 오류(CSP 위반, 404 포함), 처리되지 않은 예외, 외부 서버 요청을 모은다 */
const collectProblems = (page, siteUrl) => {
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('request', (request) => {
    const url = request.url();
    const isExternal = !url.startsWith(siteUrl) && !url.startsWith('data:');
    if (isExternal) problems.push(`외부 요청: ${url}`);
  });
  return problems;
};

export const test = base.extend({
  /** 화면에 문제가 생기면 그 테스트는 실패한다. 실패 상황을 일부러 만들 때만 false 로 바꾼다 */
  failsOnProblem: [true, { option: true }],

  page: async ({ page, baseURL, failsOnProblem }, use) => {
    const problems = collectProblems(page, baseURL);
    await use(page);
    if (failsOnProblem) expect(problems).toEqual([]);
  },

  /** 처음 방문한 상태로 연 지도 */
  map: async ({ page }, use) => {
    const map = new MapPage(page);
    await map.open();
    await use(map);
  },
});

export { expect };
