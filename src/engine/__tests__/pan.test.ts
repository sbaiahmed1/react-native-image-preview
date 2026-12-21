import { makeEngine, type Point } from './harness';

const C: Point = [195, 422];

function zoomedTwice() {
  const t = makeEngine();
  t.pinch(C, 100, 200, 300);
  t.settle();
  return t;
}

describe('zoomed pan', () => {
  it('pans one to one', () => {
    const t = zoomedTwice();
    t.drag([200, 422], [150, 422], 200, { release: false });
    expect(t.page().translateX).toBeCloseTo(-245, 0);
  });

  it('rubber bands past an edge', () => {
    const t = zoomedTwice();
    t.drag([100, 422], [400, 422], 300, { release: false });
    const x = t.page().translateX;
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(105);
  });

  it('glides with momentum and settles on the edge', () => {
    const t = zoomedTwice();
    t.drag([150, 422], [210, 422], 100);
    t.settle();
    expect(t.page().translateX).toBeCloseTo(0, 1);
  });

  it('springs back without passing the edge when released slowly', () => {
    const t = zoomedTwice();
    t.drag([100, 422], [400, 422], 300, { holdMs: 100 });
    let min = Infinity;
    for (let i = 0; i < 120; i++) {
      t.advance(8);
      min = Math.min(min, t.page().translateX);
    }
    expect(min).toBeGreaterThanOrEqual(-0.5);
  });

  it('hands off to the pager at the edge and back', () => {
    const t = zoomedTwice();
    t.drag([300, 422], [23, 422], 400, { release: false });
    expect(t.page().translateX).toBeCloseTo(-390, 0);
    expect(t.out().pagerPosition).toBeCloseTo(82 / 410, 2);
    t.move([[1, [200, 422]]]);
    expect(t.out().pagerPosition).toBe(0);
    expect(t.page().translateX).toBeGreaterThan(-390);
  });

  it('pages through a hand-off and resets the old page', () => {
    const t = zoomedTwice();
    t.drag([380, 422], [10, 422], 300, { holdMs: 50 });
    t.settle();
    expect(t.out().currentIndex).toBe(1);
    expect(t.page(0).scale).toBe(1);
  });
});
