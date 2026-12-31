import { testModule } from './harness';
import { mathHooks } from '../wasm';

const m = mathHooks(testModule());

describe('physics', () => {
  it('starts a spring where it was released', () => {
    expect(m.spring(100, 0, 0, 0.4, 0.86)).toBeCloseTo(100, 6);
  });

  it('lands on rest after a long gap with finite values', () => {
    for (const t of [5, 1000]) {
      const x = m.spring(300, 4000, t, 0.4, 0.86);
      expect(Number.isFinite(x)).toBe(true);
      expect(Math.abs(x)).toBeLessThan(1e-3);
    }
  });

  it('does not overshoot when critically damped from rest', () => {
    for (let t = 0; t < 2; t += 0.01) {
      expect(m.spring(100, 0, t, 0.3, 1)).toBeGreaterThanOrEqual(-1e-6);
    }
  });

  it('overshoots when underdamped', () => {
    const min = Math.min(
      ...Array.from({ length: 200 }, (_, i) =>
        m.spring(100, 0, i * 0.01, 0.4, 0.5)
      )
    );
    expect(min).toBeLessThan(0);
  });

  it('keeps the amplitude above the distance from rest', () => {
    for (let t = 0; t < 2; t += 0.01) {
      const x = m.spring(100, -900, t, 0.4, 0.86);
      expect(m.amplitude(100, -900, t, 0.4, 0.86)).toBeGreaterThanOrEqual(
        Math.abs(x) - 1e-9
      );
    }
  });

  it('decays like UIScrollView', () => {
    expect(m.decay(1000, 0.998, 100)).toBeCloseTo(499.5, 0);
  });

  it('rubber bands with Apple constants', () => {
    expect(m.rubber(0, 100, 0.55)).toBe(0);
    expect(m.rubber(10, 100, 0.55)).toBeCloseTo(5.2133, 3);
    expect(m.rubber(-10, 100, 0.55)).toBeCloseTo(-5.2133, 3);
    expect(m.rubber(1e6, 100, 0.55)).toBeLessThan(100);
  });
});
