import { makeEngine, testModule, THUMBNAIL } from './harness';
import { Engine } from '../Engine';
import { BackPhase, Command, PointerPhase } from '../types';

describe('input hardening', () => {
  it('keeps outputs finite for NaN input', () => {
    const w = makeEngine();
    w.engine.wheel(0, Number.NaN, 195, 422, true, 0);
    w.frame();
    expect(Number.isFinite(w.page().scale)).toBe(true);
    const p = makeEngine();
    p.drag([300, 422], [200, 422], 100, { release: false });
    p.now += 8;
    p.engine.pointer(PointerPhase.Move, [
      { id: 1, x: Number.NaN, y: 422, time: p.now / 1000 },
    ]);
    expect(Number.isFinite(p.out().pagerPosition)).toBe(true);
    const o = makeEngine();
    o.engine.openFrom(
      {
        drawn: { x: Number.NaN, y: 0, width: 100, height: 100 },
        clip: { x: 0, y: 0, width: 100, height: 100 },
        cornerRadius: 4,
      },
      0
    );
    o.frame();
    expect(Number.isFinite(o.page().translateX)).toBe(true);
  });

  it('keeps outputs finite for a viewport that is not a number', () => {
    const t = makeEngine();
    t.engine.setViewport(Number.NaN, 844);
    t.drag([195, 422], [195, 522], 200, { release: false });
    expect(Number.isFinite(t.page().translateX)).toBe(true);
    expect(Number.isFinite(t.page().scale)).toBe(true);
  });

  it('shows a photo at fit after the screen had no size during a pinch', () => {
    const t = makeEngine();
    t.pinch([195, 422], 100, 150, 100, { release: false });
    t.setViewport(0, 0);
    t.now += 8;
    t.move([[1, [110, 422]]]);
    t.setViewport(390, 844);
    expect(Number.isFinite(t.page().translateX)).toBe(true);
    t.release();
    t.settle();
    expect(t.page()).toMatchObject({ translateX: 0, translateY: 275.75 });
  });

  it('keeps moving when a pointer time is not a number', () => {
    const t = makeEngine();
    t.drag([350, 422], [150, 422], 200, { release: false });
    t.engine.pointer(PointerPhase.Up, [
      { id: 1, x: 150, y: 422, time: Number.NaN },
    ]);
    t.settle();
    expect(t.out().pagerPosition).toBe(1);
  });

  it('fades out when the close target has no size', () => {
    const t = makeEngine();
    t.engine.command(Command.Close, 0, 0);
    t.engine.setCloseTarget({
      ...THUMBNAIL,
      drawn: { x: 20, y: 100, width: 0, height: Number.NaN },
    });
    t.settle();
    expect(t.out().contentOpacity).toBe(0);
    expect(t.page().scale).toBeCloseTo(0.95, 2);
  });

  it('ignores a pointer id that is not a number', () => {
    const t = makeEngine();
    t.engine.pointer(PointerPhase.Down, [
      { id: Number.NaN, x: 100, y: 100, time: 0 },
    ]);
    t.drag([300, 422], [200, 422], 200, { release: false });
    expect(t.out().pagerPosition).toBeGreaterThan(0.2);
  });

  it('throws a clear error when used after destroy', () => {
    const e = new Engine(testModule());
    e.destroy();
    const calls: Array<() => unknown> = [
      () => e.setConfig({ touchSlop: 8 }),
      () => e.setViewport(390, 844),
      () => e.setLayoutDirection(true),
      () => e.setReduceMotion(true),
      () => e.setItems(1, 0),
      () => e.setItemSize(0, 10, 10),
      () => e.setItemZoomable(0, true),
      () => e.pointer(PointerPhase.Down, []),
      () => e.childClaimed(true),
      () => e.openFrom(THUMBNAIL, 0),
      () => e.openWithoutTrigger(0),
      () => e.setCloseTarget(null),
      () => e.setCloseTarget(THUMBNAIL),
      () => e.command(Command.Next, 0, 0),
      () => e.back(BackPhase.Start, 0, 0),
      () => e.wheel(0, 1, 0, 0, true, 0),
      () => e.frame(0),
      () => e.output(),
      () => e.drainEvents(),
      () => e.fitInfo(0),
      () => e.releaseVelocity(),
    ];
    for (const call of calls) expect(call).toThrow('destroyed');
    expect(() => e.destroy()).not.toThrow();
  });
});
