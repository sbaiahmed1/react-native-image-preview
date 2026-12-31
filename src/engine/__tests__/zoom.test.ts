import { makeEngine, type TestEngine } from './harness';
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

  it.each<[string, (t: TestEngine) => void]>([
    ['its finger lifts', (t) => t.up(1, [104, 692])],
    [
      'its finger lifts before another one',
      (t) => {
        t.down(2, [300, 700]);
        t.up(1, [104, 692]);
      },
    ],
  ])('keeps the tapped point in place when %s', (_, lift) => {
    const t = makeEngine();
    const { maxScale } = t.engine.fitInfo(0);
    // The tapped point is 104.25 points below the top of the photo.
    const expectInPlace = () => {
      const { scale, translateX, translateY } = t.page();
      expect(translateX + 100 * scale).toBeCloseTo(100, 2);
      expect(translateY + 104.25 * scale).toBeCloseTo(380, 2);
    };
    t.tap([100, 380]);
    t.advance(60);
    t.down(1, [100, 380]);
    for (const y of [392, 492, 692]) {
      t.move([[1, [104, y]]]);
      expectInPlace();
    }
    expect(t.page().scale).toBeGreaterThan(maxScale);
    lift(t);
    t.settle();
    expect(t.page().scale).toBeCloseTo(maxScale, 3);
    expectInPlace();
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

  it('never steps an animation backward when a frame time goes back', () => {
    const t = makeEngine();
    t.doubleTap([195, 422]);
    t.advance(100);
    const a = t.page().scale;
    t.now -= 30;
    t.frame();
    expect(t.page().scale).toBeGreaterThanOrEqual(a);
  });

  it('keeps one-finger zoom steady when its finger lifts with another finger down', () => {
    const t = makeEngine();
    t.tap([195, 422]);
    t.advance(60);
    t.drag([195, 422], [195, 482], 200, { release: false });
    t.down(2, [300, 700]);
    const before = t.page().scale;
    t.up(1, [195, 482]);
    t.move([[2, [301, 701]]]);
    expect(t.page().scale).toBeCloseTo(before, 2);
  });

  it('sends ZoomSettled when a tap stops a zoom animation part way', () => {
    const t = makeEngine();
    t.doubleTap([195, 422]);
    t.advance(60);
    t.tap([100, 600]);
    t.advance(400);
    t.settle();
    expect(t.eventsOf(EventType.ZoomSettled).length).toBeGreaterThanOrEqual(1);
  });

  it('zooms back out with a second double tap during the zoom in', () => {
    const t = makeEngine();
    t.doubleTap([195, 422]);
    t.advance(100);
    t.doubleTap([195, 422]);
    t.settle();
    expect(t.page().scale).toBe(1);
  });
});
