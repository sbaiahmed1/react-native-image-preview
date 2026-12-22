import { makeEngine } from './harness';
import { Command, EventType, PointerPhase } from '../types';

const STRIDE = 410;

describe('pager', () => {
  it('follows the finger one to one at fit', () => {
    const t = makeEngine();
    t.drag([300, 422], [200, 422], 200, { release: false });
    expect(t.out().pagerPosition).toBeCloseTo(100 / STRIDE, 3);
  });

  it('snaps back below a third of the width when slow', () => {
    const t = makeEngine();
    t.drag([300, 422], [200, 422], 400, { holdMs: 100 });
    t.settle();
    expect(t.out().pagerPosition).toBe(0);
    expect(t.eventsOf(EventType.IndexChanged)).toHaveLength(0);
  });

  it('commits past a third of the width', () => {
    const t = makeEngine();
    t.drag([350, 422], [200, 422], 400, { holdMs: 100 });
    t.settle();
    expect(t.out().currentIndex).toBe(1);
    expect(t.eventsOf(EventType.IndexChanged)).toEqual([
      expect.objectContaining({ index: 1 }),
    ]);
  });

  it('commits a short fast fling and never skips a page', () => {
    const t = makeEngine();
    t.drag([300, 422], [240, 422], 50);
    t.settle();
    expect(t.out().currentIndex).toBe(1);
    t.drag([380, 422], [20, 422], 60);
    t.settle();
    expect(t.out().currentIndex).toBe(2);
  });

  it('counts a fling during a settle from its target', () => {
    const t = makeEngine();
    t.drag([300, 422], [240, 422], 50);
    t.advance(50);
    t.drag([300, 422], [240, 422], 50);
    t.settle();
    expect(t.out().currentIndex).toBe(2);
  });

  it('rubber bands before the first page', () => {
    const t = makeEngine();
    t.drag([100, 422], [300, 422], 200, { release: false });
    const p = t.out().pagerPosition;
    expect(p).toBeLessThan(0);
    expect(p).toBeGreaterThan(-200 / STRIDE);
    t.up(1, [300, 422]);
    t.settle();
    expect(t.out().pagerPosition).toBe(0);
  });

  it('mirrors in right-to-left layouts', () => {
    const t = makeEngine({ rtl: true });
    t.drag([100, 422], [250, 422], 300, { holdMs: 100 });
    t.settle();
    expect(t.out().currentIndex).toBe(1);
  });

  it('returns to rest on cancel', () => {
    const t = makeEngine();
    t.drag([350, 422], [150, 422], 200, { release: false });
    t.cancel();
    t.settle();
    expect(t.out().pagerPosition).toBe(0);
  });

  it('lands exactly after a long frame gap', () => {
    const t = makeEngine();
    t.drag([350, 422], [150, 422], 200);
    t.now += 5000;
    expect(t.frame()).toBe(false);
    expect(t.out().pagerPosition).toBe(1);
  });

  it('catches a moving page where it was shown when the touch is stamped before the frame time', () => {
    const t = makeEngine({ index: 2 });
    t.drag([300, 422], [240, 422], 50);
    t.advance(40);
    const shown = t.out().pagerPosition;
    t.engine.pointer(PointerPhase.Down, [
      { id: 7, x: 200, y: 400, time: (t.now - 8) / 1000 },
    ]);
    expect(Math.abs(t.out().pagerPosition - shown) * STRIDE).toBeLessThan(0.5);
  });

  it('pinches, swipes to close and double taps once the page looks landed', () => {
    const tail = () => {
      const t = makeEngine({ index: 1 });
      t.drag([300, 422], [240, 422], 50);
      t.advance(350);
      return t;
    };
    const p = tail();
    p.pinch([195, 422], 100, 250, 300, { release: false });
    expect(p.page().scale).toBeGreaterThan(1.5);
    const d = tail();
    d.drag([195, 422], [195, 650], 200, { release: false });
    expect(d.out().dismissProgress).toBeGreaterThan(0.5);
    const z = tail();
    z.doubleTap([195, 422]);
    z.settle();
    expect(z.page().scale).toBeGreaterThan(1.5);
  });

  it('stays on the current page when a near commit is flicked back', () => {
    const t = makeEngine({ index: 2 });
    t.down(1, [390, 422]);
    for (let i = 1; i <= 40; i++) {
      t.now += 10;
      t.move([[1, [390 - i * 9, 422]]]);
    }
    t.advance(100);
    for (let i = 1; i <= 3; i++) {
      t.now += 8;
      t.move([[1, [30 + i * 10, 422]]]);
    }
    t.up(1, [60, 422]);
    t.settle();
    expect(t.out().currentIndex).toBe(2);
  });

  it('lands on the start page when a fling reverses the drag', () => {
    const t = makeEngine({ index: 1 });
    t.down(1, [20, 422]);
    for (let i = 1; i <= 30; i++) {
      t.now += 10;
      t.move([[1, [20 + i * 9, 422]]]);
    }
    for (let i = 1; i <= 6; i++) {
      t.now += 8;
      t.move([[1, [290 - i * 20, 422]]]);
    }
    t.up(1, [170, 422]);
    t.settle();
    expect(t.out().currentIndex).toBe(1);
  });

  it('returns to the start page when a short drag is flicked back', () => {
    const t = makeEngine({ index: 2 });
    t.drag([350, 422], [230, 422], 300, { release: false });
    for (let i = 1; i <= 4; i++) {
      t.now += 8;
      t.move([[1, [230 + i * 12, 422]]]);
    }
    t.up(1, [278, 422]);
    t.settle();
    expect(t.out().currentIndex).toBe(2);
  });

  it.each<[string, boolean, number]>([
    ['left to right', false, -1],
    ['right to left', true, 1],
  ])(
    'counts the direction of a release from where the finger landed, %s',
    (_, rtl, forward) => {
      const swipe = (moves: Array<[ms: number, way: number]>) => {
        const t = makeEngine({ index: 1, rtl });
        t.down(1, [195, 422]);
        let x = 195;
        for (const [ms, way] of moves) {
          t.now += ms;
          x = 195 + way * forward;
          t.move([[1, [x, 422]]]);
        }
        t.up(1, [x, 422]);
        t.settle();
        return t.out().currentIndex;
      };
      const fallsBackAsItLifts = swipe([
        [16, 40],
        [16, 39],
      ]);
      expect(fallsBackAsItLifts).toBe(2);
      const flickedBackToItsStart = swipe([
        [16, 12],
        [100, 100],
        [30, 55],
        [30, 6],
      ]);
      expect(flickedBackToItsStart).toBe(1);
    }
  );

  it('returns to the start page when a second finger flicks back', () => {
    const t = makeEngine({ index: 2 });
    t.drag([350, 422], [160, 422], 300, { release: false });
    t.down(2, [100, 600]);
    t.up(1, [160, 422]);
    for (let i = 1; i <= 5; i++) {
      t.now += 8;
      t.move([[2, [100 + i * 8, 600]]]);
    }
    t.up(2, [140, 600]);
    t.settle();
    expect(t.out().currentIndex).toBe(2);
  });

  it.each([
    ['forward', 300, 240, 3],
    ['back', 240, 300, 1],
  ])(
    'moves one page %s when a second fling starts before the first got going',
    (_, from, to, page) => {
      const t = makeEngine({ index: 2 });
      t.drag([from, 422], [to, 422], 50);
      t.advance(8);
      t.drag([from, 422], [to, 422], 50);
      t.settle();
      expect(t.out().currentIndex).toBe(page);
    }
  );

  it('stays under the finger that catches a jump over several pages', () => {
    const t = makeEngine();
    t.engine.command(Command.GoTo, 4, 0);
    t.advance(30);
    const shown = t.out().pagerPosition;
    expect(shown).toBeLessThan(1);
    t.drag([300, 422], [280, 422], 50, { release: false });
    expect(t.out().pagerPosition).toBeCloseTo(shown + 20 / STRIDE, 1);
    t.advance(100);
    t.up(1, [280, 422]);
    t.settle();
    expect(t.out().currentIndex).toBeLessThan(2);
  });

  it('stays in the list when a fling on a narrow screen is caught past the last page', () => {
    const t = makeEngine({ width: 60, height: 120, index: 3 });
    t.down(1, [58, 60]);
    t.now += 4;
    t.move([[1, [18, 60]]]);
    t.up(1, [18, 60]);
    t.advanceUntil(() => t.out().pagerPosition > 5);
    t.drag([40, 60], [20, 60], 20, { release: false });
    expect(t.out().currentIndex).toBe(4);
    t.release();
    t.settle();
    expect(t.out().currentIndex).toBe(4);
  });

  it('stays under the finger that catches the strip past the first page', () => {
    const t = makeEngine();
    t.drag([60, 422], [360, 422], 300, { holdMs: 60 });
    t.advance(30);
    const shown = t.out().pagerPosition;
    expect(shown * STRIDE).toBeLessThan(-40);
    t.down(1, [200, 422]);
    t.now += 8;
    t.move([[1, [212, 422]]]);
    expect(t.out().pagerPosition).toBeCloseTo(shown, 5);
    t.now += 8;
    t.move([[1, [224, 422]]]);
    const pulled = (shown - t.out().pagerPosition) * STRIDE;
    expect(pulled).toBeGreaterThan(0);
    expect(pulled).toBeLessThan(12);
  });
});
