import { makeEngine } from './harness';
import { Claim, EventType, PointerPhase } from '../types';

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

  it('declines a swipe that cannot close the viewer until the finger lifts', () => {
    const t = makeEngine({ config: { swipeToCloseEnabled: 0 } });
    t.drag([195, 422], [195, 522], 200, { release: false });
    expect(t.out().claim).toBe(Claim.Declined);
    t.move([[1, [80, 522]]]);
    expect(t.out().claim).toBe(Claim.Declined);
    expect(t.out().pagerPosition).toBe(0);
    t.up(1, [80, 522]);
    expect(t.out().claim).toBe(Claim.Undecided);
    t.drag([300, 422], [200, 422], 200, { release: false });
    expect(t.out().claim).toBe(Claim.Claimed);
  });

  it('declines a pinch on a page that cannot zoom', () => {
    const t = makeEngine();
    t.engine.setItemZoomable(0, false);
    t.pinch([195, 422], 100, 200, 300, { release: false });
    expect(t.out().claim).toBe(Claim.Declined);
    expect(t.page().scale).toBe(1);
    t.release();
    expect(t.out().claim).toBe(Claim.Undecided);
  });

  it('returns a page made non-zoomable while zoomed to fit', () => {
    const t = makeEngine();
    t.pinch([195, 422], 100, 200, 300);
    t.settle();
    t.engine.setItemZoomable(0, false);
    t.frame();
    expect(t.page().scale).toBe(1);
  });

  it('yields to a child that claims after the long press', () => {
    const t = makeEngine({ index: 1 });
    t.engine.setItemZoomable(1, false);
    t.down(1, [195, 422]);
    t.advance(600);
    t.engine.childClaimed(true);
    t.now += 16;
    t.move([[1, [195, 522]]]);
    expect(t.out().claim).toBe(Claim.Declined);
    expect(t.out().dismissProgress).toBe(0);
  });

  it('never rests between pages when a page stops being zoomable', () => {
    const t = makeEngine();
    t.pinch([195, 422], 100, 200, 300);
    t.settle();
    t.drag([300, 422], [23, 422], 400, { release: false });
    expect(t.out().pagerPosition).toBeGreaterThan(0.1);
    t.engine.setItemZoomable(0, false);
    t.up(1, [23, 422]);
    t.settle();
    expect(t.out().pagerPosition).toBe(0);
  });

  it('ends a pinch once when its page stops being zoomable', () => {
    const t = makeEngine();
    t.pinch([195, 422], 100, 200, 300, { release: false });
    t.engine.setItemZoomable(0, false);
    expect(t.page().scale).toBe(1);
    t.now += 8;
    t.move([
      [1, [40, 422]],
      [2, [350, 422]],
    ]);
    expect(t.page().scale).toBe(1);
    t.release();
    t.settle();
    expect(t.eventsOf(EventType.ZoomSettled)).toHaveLength(1);
  });

  it('sends one ZoomSettled when a zoom held by a finger is reset', () => {
    const t = makeEngine();
    t.doubleTap([195, 422]);
    t.advance(60);
    t.down(1, [195, 422]);
    t.engine.setItemZoomable(0, false);
    t.up(1, [195, 422]);
    expect(t.eventsOf(EventType.ZoomSettled)).toHaveLength(1);
  });

  it('stays silent when a tap on a custom page stops a page change', () => {
    const t = makeEngine();
    t.engine.setItemZoomable(1, false);
    t.drag([300, 422], [240, 422], 50);
    t.advance(60);
    t.engine.pointer(PointerPhase.Down, [
      { id: 1, x: 195, y: 422, time: t.now / 1000 },
    ]);
    t.engine.pointer(PointerPhase.Up, [
      { id: 1, x: 195, y: 422, time: t.now / 1000 + 0.03 },
    ]);
    t.settle();
    expect(t.eventsOf(EventType.SingleTap)).toHaveLength(0);
  });
});
