import { makeEngine } from './harness';
import { BackPhase, EventType, TransitionPhase, CloseReason } from '../types';

const trigger = {
  drawn: { x: 20, y: 100, width: 120, height: 90 },
  clip: { x: 20, y: 100, width: 90, height: 90 },
  cornerRadius: 12,
};
const s0 = 120 / 390;

describe('transitions', () => {
  it('opens from the thumbnail and lands at fit', () => {
    const t = makeEngine();
    t.engine.openFrom(trigger, t.now / 1000);
    t.frame();
    const first = t.out();
    expect(first.transitionPhase).toBe(TransitionPhase.Opening);
    expect(t.page().scale).toBeCloseTo(s0, 2);
    expect(first.clipRect.width).toBeCloseTo(90 / s0, 0);
    expect(first.cornerRadius).toBeGreaterThan(11);
    expect(first.chromeVisibility).toBe(0);
    t.settle();
    const last = t.out();
    expect(t.page()).toEqual({
      index: 0,
      scale: 1,
      translateX: 0,
      translateY: 275.75,
    });
    expect(last.clipRect).toEqual({ x: 0, y: 0, width: 390, height: 292.5 });
    expect(last.cornerRadius).toBe(0);
    expect(last.backdropOpacity).toBe(1);
    expect(last.chromeVisibility).toBe(1);
    expect(t.eventsOf(EventType.Opened)).toHaveLength(1);
  });

  it('fades in without a trigger', () => {
    const t = makeEngine();
    t.engine.openWithoutTrigger(t.now / 1000);
    t.frame();
    expect(t.out().contentOpacity).toBeLessThan(0.2);
    t.settle();
    expect(t.out().contentOpacity).toBe(1);
  });

  it('crossfades under Reduce Motion', () => {
    const t = makeEngine();
    t.engine.setReduceMotion(true);
    t.engine.openFrom(trigger, t.now / 1000);
    t.advance(100);
    expect(t.page().scale).toBe(1);
    expect(t.out().contentOpacity).toBeCloseTo(0.5, 1);
    t.settle(400);
  });

  it('closes onto the target after a committed swipe', () => {
    const t = makeEngine();
    t.drag([195, 300], [195, 540], 600, { holdMs: 100 });
    t.engine.setCloseTarget(trigger);
    t.settle();
    expect(t.page().scale).toBeCloseTo(s0, 2);
    expect(t.page().translateX).toBeCloseTo(20, 0);
    expect(t.out().cornerRadius).toBeCloseTo(12, 1);
    expect(t.out().backdropOpacity).toBe(0);
    expect(t.eventsOf(EventType.Closed)).toHaveLength(1);
  });

  it('follows and closes on predictive back', () => {
    const t = makeEngine();
    t.engine.back(BackPhase.Start, 0, t.now / 1000);
    t.engine.back(BackPhase.Progress, 0.5, t.now / 1000);
    t.frame();
    expect(t.page().scale).toBeCloseTo(0.95, 3);
    expect(t.out().backdropOpacity).toBeCloseTo(0.75, 3);
    t.engine.back(BackPhase.Cancel, 0, t.now / 1000);
    t.settle();
    expect(t.page().scale).toBe(1);
    t.engine.back(BackPhase.Start, 0, t.now / 1000);
    t.engine.back(BackPhase.Commit, 1, t.now / 1000);
    expect(t.engine.drainEvents().map((e) => e.reason)).toContain(
      CloseReason.Back
    );
  });

  it('takes a touch that lands late in the open flight', () => {
    const t = makeEngine();
    t.engine.openFrom(trigger, 0);
    t.advance(150);
    t.down(1, [300, 422]);
    t.advance(450);
    for (let i = 1; i <= 20; i++) {
      t.now += 10;
      t.move([[1, [300 - i * 10, 422]]]);
    }
    expect(t.out().pagerPosition).toBeGreaterThan(0.3);
    expect(t.eventsOf(EventType.LongPress)).toHaveLength(0);
  });

  it('starts a back close during the open flight from the shown pose', () => {
    const t = makeEngine();
    t.engine.openFrom(trigger, 0);
    t.advance(60);
    const shown = t.page();
    t.engine.back(BackPhase.Commit, 1, t.now / 1000);
    t.engine.setCloseTarget(trigger);
    t.frame();
    expect(Math.abs(t.page().scale - shown.scale)).toBeLessThan(0.05);
  });

  it('opens without a flight from an empty trigger', () => {
    const t = makeEngine();
    t.engine.openFrom(
      { ...trigger, drawn: { x: 0, y: 0, width: 0, height: 0 } },
      t.now / 1000
    );
    t.frame();
    expect(t.out().contentOpacity).toBeLessThan(0.2);
    expect(t.page().scale).toBeCloseTo(0.95, 2);
  });
});
