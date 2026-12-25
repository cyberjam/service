import { existsSync } from 'node:fs';

import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

/** 배포 주소(/service/)처럼 하위 경로에서 열어, 절대 경로로 적은 파일이 있으면 실패하게 한다 */
const SITE_URL = `http://127.0.0.1:${PORT}/dist/`;

const hasSampleSite = existsSync(new URL('dist/build.json', import.meta.url));
if (!hasSampleSite) {
  throw new Error(
    '예시 사이트가 없습니다. 먼저 python -m pipeline.sample 을 실행하세요.',
  );
}

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    ...devices['Pixel 7'],
    baseURL: SITE_URL,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    permissions: ['clipboard-read', 'clipboard-write'],
    contextOptions: { reducedMotion: 'reduce' },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `python3 -m http.server ${PORT} --bind 127.0.0.1`,
    url: SITE_URL,
    reuseExistingServer: !process.env.CI,
    stderr: 'ignore',
  },
});
