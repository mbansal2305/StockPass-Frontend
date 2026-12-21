import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { scrollCurrentMonthRows } from './scrollCurrentMonth';

function row(width: number, left: number, monthLeft: number, monthWidth: number) {
  const month: HTMLElement = Object.create(null);
  Object.defineProperties(month, {
    offsetWidth: { value: monthWidth },
    getBoundingClientRect: { value: () => ({ left: monthLeft }) }
  });
  const element: HTMLElement = Object.create(null);
  Object.defineProperties(element, {
    clientWidth: { value: width, writable: true },
    scrollLeft: { value: 0, writable: true },
    getBoundingClientRect: { value: () => ({ left }) },
    querySelector: { value: () => month }
  });
  return element;
}

test('centers current month for each visible row without resetting manual scrolling', () => {
  const first = row(320, 10, 610, 100);
  const second = row(320, 10, 610, 100);
  const container: HTMLElement = Object.create(null);
  Object.defineProperty(container, 'querySelectorAll', { value: () => [first, second] });
  const initialized = new WeakSet<HTMLElement>();
  scrollCurrentMonthRows(container, '[data-electricity-months]', initialized);
  assert.equal(first.scrollLeft, 490);
  assert.equal(second.scrollLeft, 490);
  first.scrollLeft = 100;
  scrollCurrentMonthRows(container, '[data-electricity-months]', initialized);
  assert.equal(first.scrollLeft, 100);
});

test('defers hidden rows until they become visible', () => {
  const hidden = row(0, 10, 610, 100);
  const container: HTMLElement = Object.create(null);
  Object.defineProperty(container, 'querySelectorAll', { value: () => [hidden] });
  const initialized = new WeakSet<HTMLElement>();
  scrollCurrentMonthRows(container, '[data-electricity-months]', initialized);
  assert.equal(hidden.scrollLeft, 0);
  Object.defineProperty(hidden, 'clientWidth', { value: 320 });
  scrollCurrentMonthRows(container, '[data-electricity-months]', initialized);
  assert.equal(hidden.scrollLeft, 490);
});
