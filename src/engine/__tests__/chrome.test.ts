import { makeEngine, type TestEngine } from './harness';
import { Command, EventType } from '../types';

describe('chrome', () => {
  it('toggles on a single tap', () => {
    const t = makeEngine();
    t.tap([195, 422]);
    t.advance(300);
    t.settle();
    expect(t.out().chromeVisibility).toBe(0);
    t.tap([195, 422]);
    t.advance(300);
    t.settle();
    expect(t.out().chromeVisibility).toBe(1);
  });

  it('hides while zoomed and returns at fit', () => {
    const t = makeEngine();
    t.pinch([195, 422], 100, 150, 300);
    t.settle();
    expect(t.out().chromeVisibility).toBe(0);
    t.doubleTap([195, 422]);
    t.settle();
    expect(t.out().chromeVisibility).toBe(1);
  });

  it('stays hidden at fit when the user hid it', () => {
    const t = makeEngine();
    t.tap([195, 422]);
    t.advance(300);
    t.pinch([195, 422], 100, 150, 300);
    t.settle();
    t.doubleTap([195, 422]);
    t.settle();
    expect(t.out().chromeVisibility).toBe(0);
  });

  it('does not toggle the chrome when a tap stops a glide', () => {
    const t = makeEngine();
    t.pinch([195, 422], 100, 200, 300);
    t.settle();
    t.drag([150, 422], [210, 422], 100);
    t.advance(30);
    t.tap([195, 422]);
    t.advance(300);
    t.settle();
    expect(t.eventsOf(EventType.SingleTap)).toHaveLength(0);
    expect(t.out().chromeVisibility).toBe(0);
  });

  it.each<[string, (t: TestEngine) => void]>([
    [
      'a glide',
      (t) => {
        t.doubleTap([195, 422]);
        t.settle();
        t.drag([150, 422], [210, 422], 100);
        t.advance(2500);
      },
    ],
    [
      'a double tap zoom',
      (t) => {
        t.doubleTap([195, 422]);
        t.advance(400);
      },
    ],
    [
      'a cancelled close drag',
      (t) => {
        t.drag([195, 422], [195, 522], 400, { holdMs: 100 });
        t.advance(400);
      },
    ],
  ])('takes a tap once %s looks finished', (_, start) => {
    const t = makeEngine();
    start(t);
    expect(t.out().needsFrame).toBe(true);
    t.tap([195, 422]);
    t.advance(400);
    expect(t.eventsOf(EventType.SingleTap)).toHaveLength(1);
  });

  it.each<[string, (t: TestEngine) => void]>([
    ['a page stops being zoomable', (t) => t.engine.setItemZoomable(0, false)],
    ['the item is replaced', (t) => t.engine.setItems(5, 0, true)],
    [
      'a jump to another page',
      (t) => t.engine.command(Command.JumpTo, 2, t.now / 1000),
    ],
  ])('comes back on its own after %s resets the zoom', (_, reset) => {
    const t = makeEngine();
    t.doubleTap([195, 422]);
    t.settle();
    expect(t.out().chromeVisibility).toBe(0);
    reset(t);
    expect(t.out().needsFrame).toBe(true);
    t.settle();
    expect(t.out().chromeVisibility).toBe(1);
  });
});
