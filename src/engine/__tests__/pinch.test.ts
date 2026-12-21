import { makeEngine, type Point } from './harness';
import { EventType, CloseReason } from '../types';

const C: Point = [195, 422];

describe('pinch', () => {
  it('zooms around the centroid', () => {
    const t = makeEngine();
    t.pinch(C, 100, 200, 300, { release: false });
    const p = t.page();
    expect(p.scale).toBeCloseTo(2, 2);
    expect(p.translateX).toBeCloseTo(-195, 0);
    expect(p.translateY).toBeCloseTo(129.5, 0);
  });

  it('pans with two fingers', () => {
    const t = makeEngine();
    t.pinch(C, 100, 200, 300, { release: false, pan: [-50, 0] });
    expect(t.page().translateX).toBeCloseTo(-245, 0);
  });

  it('rubber bands past max and springs back to it', () => {
    const t = makeEngine();
    t.pinch(C, 50, 400, 400, { release: false });
    const max = t.engine.fitInfo(0).maxScale;
    expect(t.page().scale).toBeGreaterThan(max);
    expect(t.page().scale).toBeLessThan(max * 1.5);
    t.release();
    t.settle();
    expect(t.page().scale).toBeCloseTo(max, 3);
    expect(t.eventsOf(EventType.ZoomSettled).at(-1)?.value).toBeCloseTo(max, 3);
    expect(t.eventsOf(EventType.ZoomLimit).length).toBeGreaterThanOrEqual(1);
  });

  it('springs back to fit above the close scale', () => {
    const t = makeEngine();
    t.pinch(C, 200, 170, 400);
    t.settle();
    expect(t.page().scale).toBeCloseTo(1, 3);
    expect(t.eventsOf(EventType.CloseRequested)).toHaveLength(0);
  });

  it('closes below 0.75 of fit, and when shrinking fast', () => {
    const slow = makeEngine();
    slow.pinch(C, 200, 120, 400);
    expect(slow.eventsOf(EventType.CloseRequested)).toEqual([
      expect.objectContaining({ reason: CloseReason.Pinch }),
    ]);
    const fast = makeEngine();
    fast.pinch(C, 200, 170, 60);
    expect(fast.eventsOf(EventType.CloseRequested)).toHaveLength(1);
  });

  it('reports close progress below fit', () => {
    const t = makeEngine();
    t.pinch(C, 200, 175, 300, { release: false });
    expect(t.out().dismissProgress).toBeCloseTo(0.5, 1);
  });

  it('hands a pinch to the remaining finger without a jump', () => {
    const t = makeEngine();
    t.pinch(C, 100, 200, 300, { release: false });
    const before = t.page();
    t.up(2, [295, 422]);
    t.move([[1, [96, 422]]]);
    const after = t.page();
    expect(Math.abs(after.translateX - before.translateX)).toBeLessThan(2);
    expect(after.scale).toBeCloseTo(before.scale, 3);
  });

  it('reports a zoom limit once per dip below fit', () => {
    const t = makeEngine();
    t.pinch(C, 200, 150, 200, { release: false });
    for (let i = 1; i <= 24; i++) {
      t.now += 8;
      const d = 150 + (50 * i) / 24;
      t.move([
        [1, [195 - d / 2, 422]],
        [2, [195 + d / 2, 422]],
      ]);
    }
    expect(t.eventsOf(EventType.ZoomLimit)).toHaveLength(1);
  });

  it('reports crossing the pinch close scale', () => {
    const t = makeEngine();
    t.pinch(C, 200, 140, 300, { release: false });
    expect(t.eventsOf(EventType.CloseThreshold)).toHaveLength(1);
  });
});
