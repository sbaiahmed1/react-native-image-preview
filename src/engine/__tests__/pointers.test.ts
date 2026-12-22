import { makeEngine } from './harness';
import { Claim, Command, EventType, PointerPhase } from '../types';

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
    t.drag([195, 422], [200, 422], 50);
    t.advance(300);
    expect(t.eventsOf(EventType.SingleTap)).toHaveLength(1);
    t.drag([195, 422], [230, 422], 100, { release: false });
    expect(t.out().claim).toBe(Claim.Claimed);
  });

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
