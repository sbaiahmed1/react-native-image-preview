import { makeEngine } from './harness';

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
});
