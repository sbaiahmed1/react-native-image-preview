import { makeEngine, testModule } from './harness';
import { Engine } from '../Engine';
import { PointerPhase } from '../types';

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
    const v = makeEngine();
    v.engine.setViewport(Number.NaN, 844);
    v.frame();
    for (const page of v.out().pages.slice(0, v.out().mountedCount)) {
      expect(Number.isFinite(page.translateX)).toBe(true);
    }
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
    expect(() => e.output()).toThrow('destroyed');
  });
});
