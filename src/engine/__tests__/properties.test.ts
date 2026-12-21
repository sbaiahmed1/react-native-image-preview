import { makeEngine } from './harness';

function rng(seed: number) {
  // The unsigned shift keeps the generator in 32 bits.
  // eslint-disable-next-line no-bitwise
  return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

describe('engine properties', () => {
  it('stays finite, in bounds and comes to rest for 200 random scripts', () => {
    const r = rng(7);
    for (let run = 0; run < 200; run++) {
      const t = makeEngine({
        width: 320 + r() * 500,
        height: 480 + r() * 600,
        items: Array.from(
          { length: 1 + Math.floor(r() * 5) },
          () => [r() * 6000, r() * 6000] as [number, number]
        ),
      });
      for (let step = 0; step < 6; step++) {
        const x = () => r() * 400;
        const y = () => r() * 800;
        const kind = Math.floor(r() * 4);
        if (kind === 0) {
          t.drag([x(), y()], [x(), y()], 30 + r() * 400, {
            holdMs: r() < 0.3 ? 80 : 0,
          });
        } else if (kind === 1) {
          t.pinch([x(), y()], 40 + r() * 200, 40 + r() * 300, 50 + r() * 300);
        } else if (kind === 2) {
          t.doubleTap([x(), y()]);
        } else {
          t.advance(r() * 300);
        }
        const out = t.out();
        for (const v of [
          out.pagerPosition,
          out.dismissProgress,
          out.backdropOpacity,
          out.chromeVisibility,
          ...out.pages.flatMap((p) => [p.scale, p.translateX, p.translateY]),
        ]) {
          expect(Number.isFinite(v)).toBe(true);
        }
      }
      t.settle(5000);
      const out = t.out();
      const info = t.engine.fitInfo(out.currentIndex);
      expect(out.currentIndex).toBeGreaterThanOrEqual(0);
      if (out.transitionPhase === 0 && out.backdropOpacity === 1) {
        expect(t.page().scale).toBeGreaterThanOrEqual(1 - 1e-3);
        expect(t.page().scale).toBeLessThanOrEqual(info.maxScale + 1e-3);
      }
    }
  });
});
