import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { blockCoveredPage } from '../../site/static/js/ui/sheet/coveredPage.js';

const PHONE_WIDTH = 390;
const PC_WIDTH = 1280;

const createNode = (id, ...children) => {
  const node = {
    id,
    children,
    isInert: false,
    toggleAttribute: (name, isOn) => {
      if (name === 'inert') node.isInert = isOn;
    },
  };
  children.forEach((child) => Object.assign(child, { parentElement: node }));
  return node;
};

/** 화면 전체(#app)의 지도, 카드, 알림과 카드 안의 사진 */
const createPage = () => {
  const photo = createNode('photo');
  const body = createNode('body', photo, createNode('details'));
  const sheet = createNode('sheet', createNode('header'), body);
  const root = createNode('app', createNode('map'), sheet, createNode('toast'));
  const setWidth = (width, photoWidth) => {
    root.offsetWidth = width;
    photo.offsetWidth = photoWidth;
    window.dispatchEvent(new Event('resize'));
  };
  setWidth(PHONE_WIDTH, PHONE_WIDTH);
  return { photo, root, setWidth };
};

const listInert = (node) => [
  ...(node.isInert ? [node.id] : []),
  ...node.children.flatMap(listInert),
];

beforeEach(() => {
  globalThis.window = new EventTarget();
});

test('사진이 화면 전체를 덮는 동안 사진과 알림을 뺀 나머지를 막는다', () => {
  const { photo, root } = createPage();
  const release = blockCoveredPage(photo, root);
  assert.deepEqual(listInert(root), ['map', 'header', 'details']);
  release();
  assert.deepEqual(listInert(root), []);
});

test('사진 옆에 카드가 보이는 넓은 화면에서는 카드를 뺀 나머지를 막는다', () => {
  const { photo, root, setWidth } = createPage();
  const release = blockCoveredPage(photo, root);
  setWidth(PC_WIDTH, 800);
  assert.deepEqual(listInert(root), ['map']);
  setWidth(PHONE_WIDTH, PHONE_WIDTH);
  assert.deepEqual(listInert(root), ['map', 'header', 'details']);
  release();
  assert.deepEqual(listInert(root), []);
});

test('사진이 작아진 뒤에는 창의 크기가 바뀌어도 막지 않는다', () => {
  const { photo, root, setWidth } = createPage();
  const release = blockCoveredPage(photo, root);
  release();
  setWidth(PHONE_WIDTH, PHONE_WIDTH);
  assert.deepEqual(listInert(root), []);
});
