import { makeEngine } from './harness';
import { EventType } from '../types';

const STRIDE = 410;

describe('pager', () => {
  it('follows the finger one to one at fit', () => {
    const t = makeEngine();
    t.drag([300, 422], [200, 422], 200, { release: false });
    expect(t.out().pagerPosition).toBeCloseTo(100 / STRIDE, 3);
  });

  it('snaps back below a third of the width when slow', () => {
    const t = makeEngine();
    t.drag([300, 422], [200, 422], 400, { holdMs: 100 });
    t.settle();
    expect(t.out().pagerPosition).toBe(0);
    expect(t.eventsOf(EventType.IndexChanged)).toHaveLength(0);
  });

  it('commits past a third of the width', () => {
    const t = makeEngine();
    t.drag([350, 422], [200, 422], 400, { holdMs: 100 });
    t.settle();
    expect(t.out().currentIndex).toBe(1);
    expect(t.eventsOf(EventType.IndexChanged)).toEqual([
      expect.objectContaining({ index: 1 }),
    ]);
  });

  it('commits a short fast fling and never skips a page', () => {
    const t = makeEngine();
    t.drag([300, 422], [240, 422], 50);
    t.settle();
    expect(t.out().currentIndex).toBe(1);
    t.drag([380, 422], [20, 422], 60);
    t.settle();
    expect(t.out().currentIndex).toBe(2);
  });

  it('counts a fling during a settle from its target', () => {
    const t = makeEngine();
    t.drag([300, 422], [240, 422], 50);
    t.advance(50);
    t.drag([300, 422], [240, 422], 50);
    t.settle();
    expect(t.out().currentIndex).toBe(2);
  });

  it('rubber bands before the first page', () => {
    const t = makeEngine();
    t.drag([100, 422], [300, 422], 200, { release: false });
    const p = t.out().pagerPosition;
    expect(p).toBeLessThan(0);
    expect(p).toBeGreaterThan(-200 / STRIDE);
    t.up(1, [300, 422]);
    t.settle();
    expect(t.out().pagerPosition).toBe(0);
  });

  it('mirrors in right-to-left layouts', () => {
    const t = makeEngine({ rtl: true });
    t.drag([100, 422], [250, 422], 300, { holdMs: 100 });
    t.settle();
    expect(t.out().currentIndex).toBe(1);
  });

  it('returns to rest on cancel', () => {
    const t = makeEngine();
    t.drag([350, 422], [150, 422], 200, { release: false });
    t.cancel();
    t.settle();
    expect(t.out().pagerPosition).toBe(0);
  });

  it('lands exactly after a long frame gap', () => {
    const t = makeEngine();
    t.drag([350, 422], [150, 422], 200);
    t.now += 5000;
    expect(t.frame()).toBe(false);
    expect(t.out().pagerPosition).toBe(1);
  });
});
