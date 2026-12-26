import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isInAppBrowser } from '../../site/static/js/ui/homeScreen.js';

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-S921N';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';

test('카카오톡 같은 앱 안에서 연 브라우저를 구분한다', () => {
  assert.ok(isInAppBrowser(`${IPHONE} Mobile/15E148 KAKAOTALK/25.7.2 (INAPP)`));
  assert.ok(
    isInAppBrowser(`${IPHONE} Mobile/15E148 Safari/604.1 Instagram 390.0`),
  );
  assert.ok(
    isInAppBrowser(`${ANDROID}; wv) Version/4.0 Chrome/140.0 Safari/537.36`),
  );
});

test('Safari, Chrome 은 앱 안의 브라우저로 보지 않는다', () => {
  assert.ok(
    !isInAppBrowser(`${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1`),
  );
  assert.ok(
    !isInAppBrowser(`${IPHONE} CriOS/140.0 Mobile/15E148 Safari/604.1`),
  );
  assert.ok(!isInAppBrowser(`${ANDROID}) Chrome/140.0 Mobile Safari/537.36`));
});
