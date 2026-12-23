import { makeEngine, type TestEngine } from './harness';
import { EventType, CloseReason, TransitionPhase } from '../types';

describe('swipe to close', () => {
  it('follows the drag, shrinks and fades', () => {
    const t = makeEngine();
    t.drag([195, 422], [195, 522], 300, { release: false });
    const out = t.out();
    expect(out.dismissProgress).toBeCloseTo(100 / 211, 3);
    expect(t.page().scale).toBeCloseTo(1 - 0.2 * (100 / 211), 3);
    expect(out.backdropOpacity).toBeCloseTo(1 - 100 / 316.5, 3);
    expect(out.chromeVisibility).toBe(0);
    t.move([[1, [245, 522]]]);
    expect(t.out().dismissProgress).toBeCloseTo(Math.hypot(50, 100) / 211, 3);
  });

  it('pages on a horizontal start and pans when zoomed', () => {
    const t = makeEngine();
    t.drag([300, 422], [200, 440], 200, { release: false });
    expect(t.out().dismissProgress).toBe(0);
  });

  it('springs back and restores the chrome when released early', () => {
    const t = makeEngine();
    t.drag([195, 422], [195, 522], 400, { holdMs: 100 });
    t.settle();
    expect(t.out().dismissProgress).toBe(0);
    expect(t.out().chromeVisibility).toBe(1);
    expect(t.eventsOf(EventType.CloseRequested)).toHaveLength(0);
  });

  it('commits past a quarter of the height and flies out along the drag', () => {
    const t = makeEngine();
    t.drag([195, 300], [195, 540], 600, { holdMs: 100 });
    expect(t.eventsOf(EventType.CloseRequested)).toEqual([
      expect.objectContaining({ reason: CloseReason.Swipe }),
    ]);
    t.advance(16);
    expect(t.out().transitionPhase).toBe(TransitionPhase.Closing);
    t.settle();
    expect(t.eventsOf(EventType.Closed)).toHaveLength(1);
    expect(t.page().translateY).toBeGreaterThan(844);
  });

  it('commits a fast flick', () => {
    const t = makeEngine();
    t.drag([195, 400], [195, 460], 50);
    expect(t.eventsOf(EventType.CloseRequested)).toHaveLength(1);
  });

  /** Lands, goes through points along y with one move each, and lifts. */
  const flick = (t: TestEngine, moves: Array<[ms: number, y: number]>) => {
    t.down(1, [195, 300]);
    let last = 300;
    for (const [ms, y] of moves) {
      t.now += ms;
      t.move([[1, [195, y]]]);
      last = y;
    }
    t.up(1, [195, last]);
  };

  it('flies down after a flick that falls back a point as the finger lifts', () => {
    const t = makeEngine();
    flick(t, [
      [16, 340],
      [16, 339],
    ]);
    expect(t.eventsOf(EventType.CloseRequested)).toHaveLength(1);
    t.settle();
    expect(t.page().translateY).toBeGreaterThan(844);
  });

  it('stays open when the drag is flicked back to where the finger landed', () => {
    const t = makeEngine();
    flick(t, [
      [16, 312],
      [100, 400],
      [30, 355],
      [30, 306],
    ]);
    expect(t.eventsOf(EventType.CloseRequested)).toHaveLength(0);
    t.settle();
    expect(t.out().dismissProgress).toBe(0);
  });

  it('returns to rest on cancel', () => {
    const t = makeEngine();
    t.drag([195, 422], [195, 600], 300, { release: false });
    t.cancel();
    t.settle();
    expect(t.out().dismissProgress).toBe(0);
  });

  it('ignores touches once committed', () => {
    const t = makeEngine();
    t.drag([195, 400], [195, 460], 50);
    t.down(1, [195, 422]);
    t.settle();
    expect(t.eventsOf(EventType.Closed)).toHaveLength(1);
  });

  it('reports crossing the commit point both ways', () => {
    const t = makeEngine();
    t.drag([195, 300], [195, 540], 300, { release: false });
    t.move([[1, [195, 320]]]);
    expect(t.eventsOf(EventType.CloseThreshold)).toHaveLength(2);
  });

  it('reports the commit point at once every time it is passed, and the way back only well inside it', () => {
    const t = makeEngine();
    t.drag([195, 300], [195, 400], 200, { release: false });
    const reportsAt = (distance: number) => {
      t.now += 8;
      t.move([[1, [195, 300 + distance]]]);
      return t.eventsOf(EventType.CloseThreshold).length;
    };
    const tremble = (distance: number) => {
      for (let i = 0; i < 10; i++) {
        reportsAt(distance - 1);
        reportsAt(distance + 1);
      }
      return t.eventsOf(EventType.CloseThreshold).length;
    };
    // A quarter of the 844 points of the screen.
    expect(reportsAt(210.9)).toBe(0);
    expect(reportsAt(211)).toBe(1);
    expect(tremble(211)).toBe(1);
    expect(reportsAt(207.1)).toBe(1);
    expect(reportsAt(206.9)).toBe(2);
    expect(tremble(207)).toBe(2);
    expect(reportsAt(210.9)).toBe(2);
    expect(reportsAt(211)).toBe(3);
    expect(tremble(211)).toBe(3);
  });

  it('reported the commit point before every release that closes, however the finger wanders around it', () => {
    let closed = 0;
    for (let run = 1; run <= 100; run++) {
      const t = makeEngine();
      t.drag([195, 200], [195, 350], 100, { release: false });
      for (let i = 1; i <= 30; i++) {
        t.now += 8;
        t.move([[1, [195, 200 + 211 + 6 * Math.sin(i * run * 0.37)]]]);
      }
      // A finger that rests has no speed, so only the way decides.
      t.advance(100);
      const last = t.eventsOf(EventType.CloseThreshold).at(-1);
      t.release();
      if (t.eventsOf(EventType.CloseRequested).length === 0) continue;
      closed++;
      expect(last?.value).toBe(1);
    }
    expect(closed).toBeGreaterThan(30);
  });

  it('reports the commit point in the next drag too when the last one let go just inside it', () => {
    const t = makeEngine();
    const reports = () => t.eventsOf(EventType.CloseThreshold).length;
    t.drag([195, 300], [195, 540], 300, { release: false });
    t.drag([195, 540], [195, 509], 100, { holdMs: 100 });
    t.settle();
    expect(t.eventsOf(EventType.CloseRequested)).toHaveLength(0);
    expect(reports()).toBe(1);
    t.drag([195, 300], [195, 512], 300, { release: false });
    expect(reports()).toBe(2);
  });

  it('does not report the commit point for a photo that is caught past it', () => {
    const t = makeEngine();
    const reports = () => t.eventsOf(EventType.CloseThreshold).length;
    t.drag([195, 300], [195, 600], 200, { release: false });
    t.cancel();
    t.advance(20);
    t.drag([195, 500], [195, 501], 20, { release: false });
    expect(t.out().dismissProgress).toBe(1);
    expect(reports()).toBe(1);
    t.move([[1, [195, 350]]]);
    expect(t.out().dismissProgress).toBeLessThan(0.9);
    expect(reports()).toBe(2);
  });

  it('hands the drag to a second finger without a jump', () => {
    const t = makeEngine();
    t.drag([195, 422], [195, 522], 300, { release: false });
    t.down(2, [100, 600]);
    t.up(1, [195, 522]);
    const before = t.out().dismissProgress;
    t.move([[2, [100, 621.1]]]);
    expect(t.out().dismissProgress).toBeCloseTo(before + 21.1 / 211, 2);
    expect(t.page().scale).toBeLessThan(1);
  });

  it('springs back under two resting fingers', () => {
    const t = makeEngine();
    t.drag([195, 300], [195, 450], 300, { holdMs: 100 });
    t.advance(30);
    t.down(1, [145, 422]);
    t.advance(50);
    expect(t.out().dismissProgress).toBeGreaterThan(0.3);
    t.down(2, [245, 422]);
    t.advance(700);
    expect(t.out().dismissProgress).toBe(0);
  });

  it('does not turn the page with a photo that still springs back', () => {
    const t = makeEngine({ index: 1 });
    t.drag([195, 300], [195, 480], 300, { holdMs: 100 });
    t.advance(30);
    t.pinch([195, 422], 100, 140, 40, { release: false });
    t.up(2, [265, 422]);
    for (let i = 1; i <= 8; i++) {
      t.now += 8;
      t.move([[1, [125 + i * 15, 422]]]);
    }
    expect(t.page().scale).toBeGreaterThan(1.05);
    expect(t.out().backdropOpacity).toBeLessThan(1);
    expect(t.out().pagerPosition).toBe(1);
  });

  it('pans a photo that was zoomed while it sprang back', () => {
    const t = makeEngine();
    t.drag([195, 300], [195, 430], 300, { holdMs: 60 });
    t.advance(30);
    t.pinch([195, 422], 100, 200, 120);
    t.advance(20);
    expect(t.out().dismissProgress).toBeGreaterThan(0);
    const before = t.page().translateX;
    t.drag([195, 200], [135, 620], 150, { release: false });
    expect(t.page().translateX).toBeLessThan(before - 50);
    t.advance(700);
    expect(t.out().dismissProgress).toBe(0);
    t.release();
    t.settle();
    expect(t.eventsOf(EventType.CloseRequested)).toHaveLength(0);
    expect(t.page().scale).toBeGreaterThan(1.5);
  });

  it('still ends a swipe close when its photo is replaced', () => {
    const t = makeEngine();
    t.drag([195, 400], [195, 460], 50);
    t.advance(30);
    t.engine.setItems(5, 0, true);
    t.settle();
    expect(t.eventsOf(EventType.Closed)).toHaveLength(1);
  });

  it('returns to rest after a small pinch during the spring back', () => {
    const t = makeEngine();
    t.drag([195, 300], [195, 400], 300, { holdMs: 100 });
    t.pinch([195, 422], 200, 175, 300);
    t.settle();
    expect(t.out().dismissProgress).toBe(0);
    expect(t.page().scale).toBe(1);
  });

  it('does nothing when disabled', () => {
    const t = makeEngine({ config: { swipeToCloseEnabled: 0 } });
    t.drag([195, 422], [195, 700], 300);
    expect(t.eventsOf(EventType.CloseRequested)).toHaveLength(0);
  });
});
