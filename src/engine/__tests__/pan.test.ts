import {
  makeEngine,
  type EngineOptions,
  type Point,
  type TestEngine,
} from './harness';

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

  it.each([
    ['left', 1],
    ['right', -1],
  ])(
    'moves the strip only with the finger that catches a photo past its %s edge',
    (_, side) => {
      const t = makeEngine({ index: 1 });
      t.pinch(C, 100, 200, 300, { pan: [280 * side, 0] });
      t.advance(16);
      t.down(1, [195 - 12 * side, 422]);
      const x = t.screenX();
      // After this rest, the landing no longer counts in the release velocity.
      t.advance(100);
      const drag = (by: number) => {
        t.now += 8;
        t.move([[1, [195 + by * side, 422]]]);
        return (1 - t.out().pagerPosition) * 410 * side;
      };
      expect(Math.abs(drag(0))).toBe(0);
      expect(t.screenX()).toBeCloseTo(x, 2);
      expect(drag(30)).toBeCloseTo(30, 1);
      expect(t.screenX()).toBeCloseTo(x + 30 * side, 1);
      expect(Math.abs(drag(-20))).toBe(0);
      expect(t.screenX()).toBeCloseTo(x - 20 * side, 1);
      // What came back stays back, so the strip takes the whole way out again.
      expect(drag(30)).toBeCloseTo(50, 1);
      expect(t.screenX()).toBeCloseTo(x + 30 * side, 1);
      t.up(1, [195 + 30 * side, 422]);
      t.settle();
      expect(t.out().pagerPosition).toBe(1);
      expect(t.page().translateX).toBeCloseTo(side > 0 ? 0 : -390, 1);
    }
  );

  it('stops a gliding photo under a finger while the strip is on its way back', () => {
    const t = makeEngine({ index: 1 });
    t.pinch(C, 100, 380, 300);
    t.settle();
    t.drag([20, 422], [380, 422], 200, { holdMs: 100 });
    t.settle();
    t.drag([20, 422], [220, 422], 200, { holdMs: 100 });
    t.settle();
    expect(t.out().currentIndex).toBe(1);
    expect(t.page().translateX).toBeCloseTo(0, 1);
    t.drag([100, 700], [115, 400], 100);
    t.advance(60);
    expect(t.out().pagerPosition).toBeLessThan(1);
    t.down(1, [200, 500]);
    const before = t.page();
    t.advance(300);
    expect(t.page()).toEqual(before);
    t.up(1, [200, 500]);
    t.settle();
    const lowest = 844 - 292.5 * t.page().scale;
    const rest = Math.max(before.translateY, lowest);
    expect(t.page().translateY).toBeCloseTo(rest, 1);
    expect(t.out().pagerPosition).toBe(1);
  });

  it('brings a photo caught past its edge back while it glides up', () => {
    const t = makeEngine({ index: 1 });
    t.pinch(C, 100, 380, 300, { pan: [640, 0] });
    t.advance(16);
    t.down(1, [100, 600]);
    expect(t.page().translateX).toBeGreaterThan(40);
    for (let i = 1; i <= 5; i++) {
      t.now += 8;
      t.move([[1, [100 + i * 4, 600 - i * 12]]]);
    }
    t.up(1, [120, 540]);
    t.settle();
    expect(t.out().pagerPosition).toBe(1);
    expect(t.page().translateX).toBeCloseTo(0, 1);
  });

  it('goes back to a zoomed photo when a finger catches the strip and flicks it back', () => {
    const t = makeEngine({ index: 1 });
    t.pinch(C, 100, 200, 300);
    t.settle();
    t.drag([100, 422], [370, 422], 300, { holdMs: 100 });
    t.advance(24);
    expect(t.out().pagerPosition).toBeLessThan(0.9);
    t.drag([300, 422], [276, 422], 24);
    expect(t.out().pagerPosition).toBeLessThan(1);
    t.settle();
    expect(t.out().currentIndex).toBe(1);
  });

  it('does not turn a pull past the edge into a push when the strip comes to rest', () => {
    const t = makeEngine({ index: 1 });
    t.pinch(C, 100, 200, 300);
    t.settle();
    t.drag([60, 422], [355, 422], 300, { holdMs: 60 });
    t.advance(20);
    t.pinch(C, 100, 125, 30, { release: false });
    t.up(2, [257.5, 422]);
    for (let i = 1; i <= 5; i++) {
      t.now += 8;
      t.move([[1, [132.5 + i * 12, 422]]]);
    }
    expect(t.out().pagerPosition).toBeLessThan(1);
    t.advance(500);
    expect(t.out().pagerPosition).toBe(1);
    expect(t.page().translateX).toBeGreaterThan(20);
  });

  it('keeps a pushed photo in place when another finger takes over', () => {
    const t = makeEngine({ index: 1 });
    t.pinch(C, 100, 200, 300);
    t.settle();
    t.drag([100, 422], [370, 422], 300, { release: false });
    const before = t.screenX();
    expect(before).toBeGreaterThan(50);
    t.down(2, [200, 600]);
    t.advance(100);
    expect(t.screenX()).toBeCloseTo(before, 1);
    t.up(1, [370, 422]);
    expect(t.screenX()).toBeCloseTo(before, 1);
    t.advance(400);
    expect(t.out().pagerPosition).toBe(1);
    t.up(2, [200, 600]);
    t.settle();
    expect(t.page().translateX).toBeCloseTo(0, 1);
  });

  it('pans a zoomed photo again when a finger catches the strip on its way back', () => {
    const t = makeEngine({ index: 1 });
    t.pinch(C, 100, 200, 300);
    t.settle();
    t.drag([100, 422], [370, 422], 300, { holdMs: 100 });
    t.advance(40);
    expect(t.out().currentIndex).toBe(1);
    expect(t.out().pagerPosition).toBeLessThan(0.95);
    const x = t.screenX();
    t.drag([300, 422], [100, 422], 100, { release: false });
    expect(t.screenX()).toBeCloseTo(x - 200, 0);
    expect(t.out().pagerPosition).toBe(1);
    t.up(1, [100, 422]);
    t.settle();
    expect(t.out().currentIndex).toBe(1);
    expect(t.page().scale).toBeCloseTo(2, 2);
  });

  it('does not move a zoomed photo caught while the strip swings past it', () => {
    const t = makeEngine({ index: 2 });
    t.pinch(C, 100, 200, 300);
    t.settle();
    t.drag([380, 422], [80, 422], 200, { holdMs: 60 });
    t.settle();
    t.drag([300, 422], [180, 422], 60);
    t.advance(30);
    expect(t.out().currentIndex).toBe(3);
    t.drag([100, 422], [340, 422], 40);
    expect(t.out().currentIndex).toBe(2);
    t.advanceUntil(() => t.out().pagerPosition < 2);
    expect(t.out().pagerPosition).toBeLessThan(2);
    expect(t.page().translateX).toBeCloseTo(-390, 1);
    const x = t.screenX();
    t.down(1, [100, 422]);
    t.now += 8;
    t.move([[1, [112, 422]]]);
    expect(t.screenX()).toBeCloseTo(x, 2);
    t.now += 8;
    t.move([[1, [124, 422]]]);
    expect(t.screenX()).toBeCloseTo(x + 12, 2);
  });

  it('turns the page when a finger catches the strip and pushes on', () => {
    const t = makeEngine({ index: 1 });
    t.pinch(C, 100, 200, 300);
    t.settle();
    t.drag([100, 422], [370, 422], 300, { holdMs: 100 });
    t.advance(40);
    t.drag([100, 422], [300, 422], 100);
    t.settle();
    expect(t.out().currentIndex).toBe(0);
  });

  it('pages through a hand-off and resets the old page', () => {
    const t = zoomedTwice();
    t.drag([380, 422], [10, 422], 300, { holdMs: 50 });
    t.settle();
    expect(t.out().currentIndex).toBe(1);
    expect(t.page(0).scale).toBe(1);
  });
});

describe('a flick on a photo that rests at its edge', () => {
  // Side 1 is the left edge, where a finger pushes to the right. Side -1 is the right edge.
  const edges: Array<[string, number]> = [
    ['left', 1],
    ['right', -1],
  ];

  const atEdge = (side: number, options: EngineOptions = {}) => {
    const t = makeEngine({ index: 1, ...options });
    t.pinch(C, 100, 200, 300);
    t.settle();
    const [from, to] = [195 - 150 * side, 195 + 150 * side];
    t.drag([from, 422], [to, 422], 200, { holdMs: 100 });
    t.settle();
    expect(t.page().translateX).toBeCloseTo(side > 0 ? 0 : -390, 2);
    return t;
  };

  /** Lands, goes through points along x with one move each, rests and lifts. */
  const flick = (
    t: TestEngine,
    moves: Array<[ms: number, x: number]>,
    restMs = 0
  ) => {
    t.down(1, [195, 422]);
    let last = 195;
    for (const [ms, x] of moves) {
      t.now += ms;
      t.move([[1, [x, 422]]]);
      last = x;
    }
    t.advance(restMs);
    t.up(1, [last, 422]);
  };

  it.each<[string, string, number, boolean, number]>([
    ['left', 'left to right', 1, false, 0],
    ['right', 'left to right', -1, false, 2],
    ['left', 'right to left', 1, true, 2],
    ['right', 'right to left', -1, true, 0],
  ])(
    'turns the page from its %s edge when the move that claims it is the last, %s',
    (_, __, side, rtl, page) => {
      const t = atEdge(side, { rtl });
      const { translateX } = t.page();
      flick(t, [[16, 195 + 40 * side]]);
      expect(t.out().pagerPosition).toBe(1);
      expect(t.page(1).translateX).toBeCloseTo(translateX, 3);
      t.settle();
      expect(t.out().currentIndex).toBe(page);
      expect(t.out().pagerPosition).toBe(page);
    }
  );

  it.each(edges)(
    'turns the page from its %s edge when the finger falls back a point before it lifts',
    (_, side) => {
      const t = atEdge(side);
      flick(t, [
        [16, 195 + 40 * side],
        [16, 195 + 39 * side],
      ]);
      t.settle();
      expect(t.out().currentIndex).toBe(1 - side);
    }
  );

  it.each(edges)(
    'stays at its %s edge when the finger is slow or rests before it lifts',
    (_, side) => {
      const t = atEdge(side);
      const { translateX } = t.page();
      flick(t, [[80, 195 + 40 * side]]);
      t.settle();
      flick(t, [[16, 195 + 40 * side]], 60);
      t.settle();
      expect(t.out().pagerPosition).toBe(1);
      expect(t.page().translateX).toBeCloseTo(translateX, 2);
    }
  );

  it.each(edges)('only goes to its %s edge when it had room', (_, side) => {
    const t = atEdge(side);
    const { translateX } = t.page();
    t.drag([195, 422], [195 - 20 * side, 422], 100, { holdMs: 100 });
    t.settle();
    expect(t.page().translateX).toBeCloseTo(translateX - 20 * side, 2);
    flick(t, [[16, 195 + 40 * side]]);
    t.settle();
    expect(t.out().pagerPosition).toBe(1);
    expect(t.page().translateX).toBeCloseTo(translateX, 2);
  });

  it.each<[string, string, number, number, boolean]>([
    ['first', 'left to right', 0, 1, false],
    ['last', 'left to right', 4, -1, false],
    ['first', 'right to left', 0, -1, true],
    ['last', 'right to left', 4, 1, true],
  ])('stays on the %s page, %s', (_, __, index, side, rtl) => {
    const t = atEdge(side, { index, rtl });
    const { translateX } = t.page();
    flick(t, [[16, 195 + 40 * side]]);
    t.advance(30);
    expect(t.out().pagerPosition).toBe(index);
    t.settle();
    expect(t.out().pagerPosition).toBe(index);
    expect(t.page().translateX).toBeCloseTo(translateX, 2);
  });

  it('rests inside the screen after a quick back and forth on a photo with little room', () => {
    const t = makeEngine();
    t.pinch(C, 100, 110, 300);
    t.settle();
    t.drag([300, 422], [200, 422], 200, { holdMs: 100 });
    t.settle();
    expect(t.page().translateX).toBeCloseTo(-39, 1);
    t.down(1, [195, 422]);
    t.now += 16;
    t.move([[1, [135, 426]]]);
    t.now += 16;
    t.move([[1, [185, 428]]]);
    expect(t.page().translateX).toBeGreaterThan(1);
    t.up(1, [185, 428]);
    t.settle();
    expect(t.out().pagerPosition).toBe(0);
    expect(t.page().translateX).toBeLessThanOrEqual(0.01);
  });

  it.each(edges)('pans away from its %s edge', (_, side) => {
    const t = atEdge(side);
    const { translateX } = t.page();
    flick(t, [[16, 195 - 40 * side]]);
    t.settle();
    expect(t.out().pagerPosition).toBe(1);
    expect((translateX - t.page().translateX) * side).toBeGreaterThan(50);
  });

  it.each(edges)(
    'stays at its %s edge when the finger only takes back its way inside',
    (_, side) => {
      const t = atEdge(side);
      const { translateX } = t.page();
      flick(t, [
        [16, 195 - 16 * side],
        [84, 195 - 60 * side],
        [30, 195 - 6 * side],
      ]);
      t.settle();
      expect(t.out().pagerPosition).toBe(1);
      expect(t.page().translateX).toBeCloseTo(translateX, 2);
    }
  );

  it.each(edges)(
    'pans away from its %s edge when the finger turns back after a small push',
    (_, side) => {
      const t = atEdge(side);
      const { translateX } = t.page();
      flick(t, [
        [16, 195 - 25 * side],
        [100, 195 + 35 * side],
        [30, 195 - 8 * side],
      ]);
      t.settle();
      expect(t.out().pagerPosition).toBe(1);
      expect((translateX - t.page().translateX) * side).toBeGreaterThan(50);
    }
  );

  it.each(edges)(
    'stays on the rubber band past its %s edge where a pinch left it',
    (_, side) => {
      const t = makeEngine({ index: 1 });
      const pan: Point = [265 * side, 0];
      t.pinch(C, 100, 200, 300, { release: false, pan });
      t.up(2, [295 + 265 * side, 422]);
      t.now += 16;
      t.move([[1, [95 + 325 * side, 422]]]);
      t.up(1, [95 + 325 * side, 422]);
      t.settle();
      expect(t.out().pagerPosition).toBe(1);
      expect(t.page().translateX).toBeCloseTo(side > 0 ? 0 : -390, 2);
    }
  );

  it.each(edges)(
    'forgets the way of a finger when a second one touches, %s edge',
    (_, side) => {
      const t = atEdge(side);
      t.down(1, [195, 422]);
      t.now += 16;
      t.move([[1, [195 + 40 * side, 422]]]);
      t.down(2, [195, 700]);
      t.up(2, [195, 700]);
      for (const [ms, x] of [
        [100, 195 + 10 * side],
        [20, 195 + 35 * side],
      ] as const) {
        t.now += ms;
        t.move([[1, [x, 422]]]);
      }
      t.up(1, [195 + 35 * side, 422]);
      t.settle();
      expect(t.out().pagerPosition).toBe(1);
    }
  );

  it.each(edges)(
    'glides back to its %s edge when the finger pulled it inside first',
    (_, side) => {
      const t = atEdge(side);
      const { translateX } = t.page();
      flick(t, [
        [16, 195 + 20 * side],
        [100, 195 - 130 * side],
        [40, 195 - 30 * side],
      ]);
      t.settle();
      expect(t.out().pagerPosition).toBe(1);
      expect(t.page().translateX).toBeCloseTo(translateX, 2);
    }
  );
});
