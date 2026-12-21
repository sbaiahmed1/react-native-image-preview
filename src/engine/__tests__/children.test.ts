import { makeEngine } from './harness';
import { Claim, EventType } from '../types';

describe('custom pages and child claims', () => {
  it('pages and closes on a non-zoomable page, without zoom or chrome toggles', () => {
    const t = makeEngine();
    t.engine.setItemZoomable(0, false);
    t.pinch([195, 422], 100, 200, 300);
    t.settle();
    expect(t.page().scale).toBe(1);
    t.tap([195, 422]);
    t.advance(300);
    expect(t.eventsOf(EventType.SingleTap)).toHaveLength(1);
    expect(t.out().chromeVisibility).toBe(1);
    t.drag([350, 422], [150, 422], 300, { holdMs: 50 });
    t.settle();
    expect(t.out().currentIndex).toBe(1);
  });

  it('reports a tap on a non-zoomable page without waiting for a double tap', () => {
    const t = makeEngine();
    t.engine.setItemZoomable(0, false);
    t.tap([195, 422]);
    expect(t.eventsOf(EventType.SingleTap)).toHaveLength(1);
  });

  it('yields the touch to a child that claimed it first', () => {
    const t = makeEngine();
    t.down(1, [195, 422]);
    t.engine.childClaimed(true);
    t.move([[1, [195, 700]]]);
    expect(t.out().claim).toBe(Claim.Declined);
    expect(t.out().dismissProgress).toBe(0);
    t.up(1, [195, 700]);
    t.engine.childClaimed(false);
    t.drag([195, 422], [195, 522], 200, { release: false });
    expect(t.out().dismissProgress).toBeGreaterThan(0);
  });

  it('returns a page made non-zoomable while zoomed to fit', () => {
    const t = makeEngine();
    t.pinch([195, 422], 100, 200, 300);
    t.settle();
    t.engine.setItemZoomable(0, false);
    t.frame();
    expect(t.page().scale).toBe(1);
  });
});
