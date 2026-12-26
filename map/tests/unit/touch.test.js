import assert from 'node:assert/strict';
import { test } from 'node:test';

import { listenToTouch } from '../../site/static/js/ui/touch.js';

/** 카드 안의 요소. 카드에서 지워지면 그 요소에서 시작한 이벤트가 카드까지 올라가지 않는다 */
class TouchArea {
  received = [];

  #removed = [];

  constructor() {
    this.node = Object.assign(new EventTarget(), {
      contains: (target) => !this.#removed.includes(target),
    });
    const record = (event) => {
      event.preventDefault();
      this.received.push(event.type);
    };
    listenToTouch(this.node, {
      touchstart: record,
      touchmove: record,
      touchend: record,
    });
  }

  remove(...targets) {
    this.#removed.push(...targets);
  }

  /** path 의 첫 요소에서 이벤트를 시작해 차례로 올려 보내고, 브라우저의 기본 동작을 막았는지 돌려준다 */
  send(type, ...path) {
    const [target] = path;
    const isAttached = this.node.contains(target);
    const events = (isAttached ? [...path, this.node] : path).map((current) => {
      const event = new Event(type, { cancelable: true });
      Object.defineProperty(event, 'target', { value: target });
      current.dispatchEvent(event);
      return event;
    });
    return events.some(({ defaultPrevented }) => defaultPrevented);
  }
}

test('손가락이 닿은 요소가 지워져도 뗄 때까지 전달한다', () => {
  const area = new TouchArea();
  const row = new EventTarget();
  area.send('touchstart', row);
  area.remove(row);
  assert.equal(area.send('touchmove', row), true);
  area.send('touchend', row);
  assert.deepEqual(area.received, ['touchstart', 'touchmove', 'touchend']);
});

test('지워지지 않은 요소의 이벤트를 두 번 전달하지 않는다', () => {
  const area = new TouchArea();
  const row = new EventTarget();
  area.send('touchstart', row);
  area.send('touchmove', row);
  area.send('touchend', row);
  assert.deepEqual(area.received, ['touchstart', 'touchmove', 'touchend']);
});

test('앞의 터치에서 닿은 요소까지 함께 지워져도 한 번만 전달한다', () => {
  const area = new TouchArea();
  const row = new EventTarget();
  const label = new EventTarget();
  area.send('touchstart', row);
  area.send('touchstart', label, row);
  area.remove(row, label);
  area.received.length = 0;
  area.send('touchmove', label, row);
  assert.deepEqual(area.received, ['touchmove']);
});
