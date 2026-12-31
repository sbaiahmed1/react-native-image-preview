import { makeEngine } from './harness';

describe('layout', () => {
  it('fits a landscape photo and derives zoom levels', () => {
    const f = makeEngine().engine.fitInfo(0);
    expect(f.fit).toEqual({ x: 0, y: 275.75, width: 390, height: 292.5 });
    expect(f.fillScale).toBeCloseTo(2.8855, 3);
    expect(f.maxScale).toBeCloseTo(5.7709, 3);
    expect(f.doubleTapScale).toBeCloseTo(2.8855, 3);
  });

  it('uses 2.5x and 4x when fill is close to fit', () => {
    const f = makeEngine({ items: [[1170, 2532]] }).engine.fitInfo(0);
    expect(f.doubleTapScale).toBeCloseTo(2.5, 3);
    expect(f.maxScale).toBeCloseTo(4, 3);
  });

  it.each([
    [0, 0],
    [-1, 300],
    [Number.NaN, 300],
  ])('fills the page for an unknown size %p x %p', (w, h) => {
    const f = makeEngine({ items: [[w, h]] }).engine.fitInfo(0);
    expect(f.fit).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  });

  it.each([3024, 4284, 5712])(
    'has the same rect for a photo %d pixels wide and for a third of it',
    (width) => {
      const fit = (w: number) =>
        makeEngine({ items: [[w, (w * 3) / 4]] }).engine.fitInfo(0).fit;
      expect(fit(width / 3)).toEqual(fit(width));
    }
  );

  it('stays finite before the first layout', () => {
    const t = makeEngine({ width: 0, height: 0 });
    const out = t.out();
    for (const p of out.pages.slice(0, out.mountedCount)) {
      expect(
        Number.isFinite(p.scale) &&
          Number.isFinite(p.translateX) &&
          Number.isFinite(p.translateY)
      ).toBe(true);
    }
  });

  it('mounts the current page and its neighbours', () => {
    expect(
      makeEngine({ index: 0 })
        .out()
        .pages.slice(0, 2)
        .map((p) => p.index)
    ).toEqual([0, 1]);
    const mid = makeEngine({ index: 2 }).out();
    expect(mid.mountedCount).toBe(3);
    expect(mid.pages.map((p) => p.index)).toEqual([1, 2, 3]);
    expect(makeEngine({ items: [[4000, 3000]] }).out().mountedCount).toBe(1);
  });

  it('places each page at fit', () => {
    const p = makeEngine().page(0);
    expect(p).toEqual({
      index: 0,
      scale: 1,
      translateX: 0,
      translateY: 275.75,
    });
  });
});
