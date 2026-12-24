import { makeEngine } from './harness';
import { Claim, Command, EventType, Platform, PointerPhase } from '../types';

describe('pointers', () => {
  it('fires a single tap after the double tap timeout', () => {
    const t = makeEngine();
    t.tap([195, 422]);
    t.advance(200);
    expect(t.eventsOf(EventType.SingleTap)).toHaveLength(0);
    t.advance(100);
    expect(t.eventsOf(EventType.SingleTap)).toEqual([
      expect.objectContaining({ x: 195, y: 422, value: 1 }),
    ]);
  });

  it('marks a tap outside the content', () => {
    const t = makeEngine();
    t.tap([195, 100]);
    t.advance(300);
    expect(t.eventsOf(EventType.SingleTap)[0]?.value).toBe(0);
  });

  it('stays a tap inside the slop and claims past it', () => {
    const t = makeEngine();
    t.down(1, [195, 422]);
    t.now += 50;
    t.move([[1, [205, 422]]]);
    expect(t.out().claim).toBe(Claim.Undecided);
    t.up(1, [205, 422]);
    t.advance(300);
    expect(t.eventsOf(EventType.SingleTap)).toHaveLength(1);
    t.down(1, [195, 422]);
    t.move([[1, [206, 422]]]);
    expect(t.out().claim).toBe(Claim.Claimed);
  });

  it.each([
    ['iOS', Platform.IOS, 10, 250],
    ['Android', Platform.Android, 8, 300],
  ])(
    'claims a drag and waits for a second tap as %s does',
    (_, platform, slop, timeout) => {
      const drag = makeEngine({ platform });
      drag.down(1, [195, 422]);
      drag.move([[1, [195 + slop, 422]]]);
      expect(drag.out().claim).toBe(Claim.Undecided);
      drag.move([[1, [195.5 + slop, 422]]]);
      expect(drag.out().claim).toBe(Claim.Claimed);
      const scaleAfterTaps = (ms: number) => {
        const t = makeEngine({ platform });
        t.tap([195, 422]);
        t.advance(ms);
        t.tap([195, 422]);
        t.advance(1000);
        return t.page().scale;
      };
      expect(scaleAfterTaps(timeout - 10)).toBeGreaterThan(2);
      expect(scaleAfterTaps(timeout + 10)).toBe(1);
    }
  );

  it('reports a long press and nothing else', () => {
    const t = makeEngine();
    t.down(1, [195, 422]);
    t.advance(600);
    t.up(1, [195, 422]);
    t.advance(300);
    expect(t.eventsOf(EventType.LongPress)).toHaveLength(1);
    expect(t.eventsOf(EventType.SingleTap)).toHaveLength(0);
  });

  it('measures release velocity and drops it after a pause', () => {
    const t = makeEngine();
    t.drag([300, 422], [0, 422], 300, { release: false });
    t.up(1, [0, 422]);
    expect(t.engine.releaseVelocity().x).toBeCloseTo(-1000, -2);
    t.drag([300, 422], [0, 422], 300, { holdMs: 100 });
    expect(t.engine.releaseVelocity().x).toBe(0);
  });

  it('keeps velocity finite with equal or decreasing timestamps', () => {
    const t = makeEngine();
    t.down(1, [100, 400]);
    t.move([[1, [120, 400]]]);
    t.move([[1, [140, 400]]]);
    t.now -= 5;
    t.move([[1, [160, 400]]]);
    t.up(1, [160, 400]);
    const v = t.engine.releaseVelocity();
    expect(Number.isFinite(v.x) && Number.isFinite(v.y)).toBe(true);
  });

  it('ignores a third finger and a repeated down', () => {
    const t = makeEngine();
    t.down(1, [100, 400]);
    t.down(1, [101, 400]);
    t.down(2, [300, 400]);
    t.down(3, [200, 600]);
    t.advance(16);
    expect(Number.isFinite(t.page().scale)).toBe(true);
  });

  it('drops release velocity after a 45 ms pause', () => {
    const t = makeEngine({ index: 1 });
    t.drag([300, 422], [200, 422], 50, { holdMs: 45 });
    expect(t.engine.releaseVelocity().x).toBe(0);
    t.settle();
    expect(t.out().currentIndex).toBe(1);
  });

  it('pages after a held finger starts moving', () => {
    const t = makeEngine({ index: 1 });
    t.down(1, [300, 422]);
    t.advance(600);
    for (let i = 1; i <= 20; i++) {
      t.now += 10;
      t.move([[1, [300 - i * 10, 422]]]);
    }
    expect(t.out().pagerPosition).toBeGreaterThan(1.3);
  });

  it('sends no SingleTap after Closed', () => {
    const t = makeEngine();
    t.tap([195, 422]);
    t.engine.command(Command.Close, 0, t.now / 1000);
    t.settle();
    const order = t.events.map((e) => e.type);
    expect(order.slice(order.indexOf(EventType.Closed))).toEqual([
      EventType.Closed,
    ]);
  });

  it('does not turn a quick tap that arrives late into a long press', () => {
    const t = makeEngine();
    t.now = 1000;
    t.frame();
    const p = { id: 1, x: 195, y: 422 };
    t.engine.pointer(PointerPhase.Down, [{ ...p, time: 0.45 }]);
    t.engine.pointer(PointerPhase.Up, [{ ...p, time: 0.5 }]);
    t.advance(400);
    expect(t.eventsOf(EventType.LongPress)).toHaveLength(0);
    expect(t.eventsOf(EventType.SingleTap)).toHaveLength(1);
  });

  it.each<[string, number, number]>([
    ['down', 1e6, 0.03],
    ['up', 0.02, 1e6],
  ])('keeps working after a touch with a wrong %s time', (_, down, up) => {
    const t = makeEngine();
    const p = { id: 1, x: 195, y: 422 };
    t.engine.pointer(PointerPhase.Down, [{ ...p, time: down }]);
    t.engine.pointer(PointerPhase.Up, [{ ...p, time: up }]);
    t.now = 40;
    t.advance(400);
    t.settle();
    const taps = t.eventsOf(EventType.SingleTap).length;
    t.tap([195, 422]);
    t.advance(400);
    expect(t.eventsOf(EventType.SingleTap)).toHaveLength(taps + 1);
    t.engine.command(Command.Close, 0, t.now / 1000);
    t.settle();
    expect(t.eventsOf(EventType.Closed)).toHaveLength(1);
  });

  it('keeps the strip next to its page when two times almost match', () => {
    const t = makeEngine();
    t.down(1, [300, 422]);
    t.now += 0.05;
    t.move([[1, [250, 422]]]);
    t.up(1, [250, 422]);
    expect(Math.abs(t.engine.releaseVelocity().x)).toBeLessThanOrEqual(8000);
    let farthest = 0;
    while (t.frame()) {
      farthest = Math.max(farthest, t.out().pagerPosition);
      t.now += 1000 / 120;
    }
    expect(farthest).toBeLessThan(1.1);
    expect(t.out().currentIndex).toBe(1);
  });

  it('finishes a page change released with a wrong time', () => {
    const t = makeEngine();
    t.drag([350, 422], [150, 422], 200, { release: false });
    t.engine.pointer(PointerPhase.Up, [{ id: 1, x: 150, y: 422, time: 1e6 }]);
    t.advance(16);
    t.settle();
    expect(t.out().pagerPosition).toBe(1);
  });
});

describe('the start of a gesture', () => {
  it('starts a swipe where the finger is when it passes the slop', () => {
    const t = makeEngine({ index: 1 });
    t.down(1, [200, 400]);
    t.move([[1, [188, 400]]]);
    expect(t.out().claim).toBe(Claim.Claimed);
    expect(t.out().pagerPosition).toBe(1);
    t.move([[1, [178, 400]]]);
    expect(t.out().pagerPosition).toBeCloseTo(1 + 10 / 410, 5);
  });

  it('starts a pinch at the scale the photo has', () => {
    const t = makeEngine();
    t.down(1, [145, 422]);
    t.down(2, [245, 422]);
    t.move([
      [1, [133, 422]],
      [2, [257, 422]],
    ]);
    expect(t.out().claim).toBe(Claim.Claimed);
    expect(t.page().scale).toBe(1);
    t.move([
      [1, [120.6, 422]],
      [2, [269.4, 422]],
    ]);
    expect(t.page().scale).toBeCloseTo(1.2, 3);
  });

  it('starts a close drag without a jump', () => {
    const t = makeEngine();
    t.down(1, [195, 300]);
    t.move([[1, [195, 312]]]);
    expect(t.page().translateY).toBeCloseTo(275.75, 3);
    expect(t.out().dismissProgress).toBe(0);
    t.move([[1, [195, 412]]]);
    expect(t.out().dismissProgress).toBeCloseTo(100 / 211, 3);
  });

  it('starts a pan of a zoomed photo without a jump', () => {
    const t = makeEngine();
    t.doubleTap([195, 422]);
    t.settle();
    const before = t.page();
    t.down(1, [195, 422]);
    t.move([[1, [207, 422]]]);
    expect(t.page().translateX).toBeCloseTo(before.translateX, 3);
    t.move([[1, [237, 422]]]);
    expect(t.page().translateX).toBeCloseTo(before.translateX + 30, 3);
  });

  it('starts a one-finger zoom at the scale the photo has', () => {
    const t = makeEngine();
    t.tap([195, 422]);
    t.advance(100);
    t.down(1, [195, 422]);
    t.move([[1, [195, 434]]]);
    expect(t.page().scale).toBeCloseTo(1, 5);
    t.move([[1, [195, 534]]]);
    expect(t.page().scale).toBeCloseTo(Math.exp(0.8), 3);
  });

  it('starts a waiting pinch as soon as the next photo is under the fingers', () => {
    const t = makeEngine();
    t.drag([350, 422], [150, 422], 120);
    t.down(1, [80, 422]);
    t.down(2, [120, 422]);
    t.move([
      [1, [65, 422]],
      [2, [135, 422]],
    ]);
    expect(t.out().claim).toBe(Claim.Undecided);
    t.advanceUntil(() => (1 - t.out().pagerPosition) * 410 < 100);
    t.move([
      [1, [64, 422]],
      [2, [136, 422]],
    ]);
    expect(t.out().claim).toBe(Claim.Claimed);
    expect(t.page(1).scale).toBe(1);
    t.move([
      [1, [55, 422]],
      [2, [145, 422]],
    ]);
    expect(t.page(1).scale).toBeCloseTo(90 / 72, 3);
  });
});
