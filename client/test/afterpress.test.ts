// A panel's own redraws wait for a press on it to end (client afterpress.ts), so its click isn't lost.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { afterPress } from '../src/afterpress.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setup() {
  const root = new EventTarget(),
    page = new EventTarget(),
    draw = vi.fn();
  return { root, page, draw, redraw: afterPress(root, draw, page) };
}

it('draws at once with nothing pressed', () => {
  const { draw, redraw } = setup();
  redraw();
  expect(draw).toHaveBeenCalledTimes(1);
});

it('holds redraws during a press, then draws once after its click', () => {
  const { root, page, draw, redraw } = setup();
  root.dispatchEvent(new Event('pointerdown'));
  redraw();
  redraw();
  page.dispatchEvent(new Event('pointerup'));
  expect(draw).not.toHaveBeenCalled();
  vi.runAllTimers();
  expect(draw).toHaveBeenCalledTimes(1);
  redraw();
  expect(draw).toHaveBeenCalledTimes(2);
});

it('keeps holding through quick presses one after another', () => {
  const { root, page, draw, redraw } = setup();
  root.dispatchEvent(new Event('pointerdown'));
  redraw();
  page.dispatchEvent(new Event('pointerup'));
  root.dispatchEvent(new Event('pointerdown'));
  vi.runAllTimers();
  expect(draw).not.toHaveBeenCalled();
  page.dispatchEvent(new Event('pointercancel'));
  vi.runAllTimers();
  expect(draw).toHaveBeenCalledTimes(1);
});
