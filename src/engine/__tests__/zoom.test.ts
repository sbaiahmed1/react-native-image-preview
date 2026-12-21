import { makeEngine } from './harness';
import { EventType } from '../types';

describe('double tap and one-finger zoom', () => {
  it('zooms to fill at the tapped point, then back to fit', () => {
    const t = makeEngine();
    t.doubleTap([200, 400]);
    t.settle();
    const fill = t.engine.fitInfo(0).fillScale;
    const p = t.page();
    expect(p.scale).toBeCloseTo(fill, 3);
    expect(p.translateX + 200 * fill).toBeCloseTo(200, 0);
    t.doubleTap([200, 400]);
    t.settle();
    expect(t.page()).toEqual({
      index: 0,
      scale: 1,
      translateX: 0,
      translateY: 275.75,
    });
    expect(t.eventsOf(EventType.SingleTap)).toHaveLength(0);
  });

  it('uses 2.5x when fill is close to fit', () => {
    const t = makeEngine({ items: [[1170, 2532]] });
    t.doubleTap([195, 422]);
    t.settle();
    expect(t.page().scale).toBeCloseTo(2.5, 3);
  });

  it('clamps at the edges', () => {
    const t = makeEngine();
    t.doubleTap([195, 100]);
    t.settle();
    expect(t.page().translateY).toBeCloseTo(0, 1);
  });

  it('treats far apart taps as two single taps', () => {
    const t = makeEngine();
    t.tap([50, 422]);
    t.advance(60);
    t.tap([300, 422]);
    t.advance(400);
    expect(t.eventsOf(EventType.SingleTap)).toHaveLength(2);
  });

  it('zooms with one finger after a second tap', () => {
    const t = makeEngine();
    t.tap([195, 422]);
    t.advance(60);
    t.drag([195, 422], [195, 522], 300, { release: false });
    expect(t.page().scale).toBeCloseTo(Math.exp(0.8), 1);
  });

  it('stops a zoom animation where a touch lands', () => {
    const t = makeEngine();
    t.doubleTap([195, 422]);
    t.advance(50);
    t.down(1, [100, 100]);
    const frozen = t.page().scale;
    t.advance(100);
    expect(t.page().scale).toBe(frozen);
    expect(frozen).toBeGreaterThan(1);
  });

  it('snaps to fit when stopped close to it', () => {
    const t = makeEngine();
    t.pinch([195, 422], 200, 204, 200, { pan: [12, 0] });
    t.settle();
    expect(t.page().scale).toBe(1);
  });
});
