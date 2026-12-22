import { makeEngine, type Point } from './harness';
import { EventType, CloseReason, PointerPhase } from '../types';

const C: Point = [195, 422];

describe('pinch', () => {
  it('zooms around the centroid', () => {
    const t = makeEngine();
    t.pinch(C, 100, 200, 300, { release: false });
    const p = t.page();
    expect(p.scale).toBeCloseTo(2, 2);
    expect(p.translateX).toBeCloseTo(-195, 0);
    expect(p.translateY).toBeCloseTo(129.5, 0);
  });

  it('pans with two fingers', () => {
    const t = makeEngine();
    t.pinch(C, 100, 200, 300, { release: false, pan: [-50, 0] });
    expect(t.page().translateX).toBeCloseTo(-245, 0);
  });

  it('rubber bands past max and springs back to it', () => {
    const t = makeEngine();
    t.pinch(C, 50, 400, 400, { release: false });
    const max = t.engine.fitInfo(0).maxScale;
    expect(t.page().scale).toBeGreaterThan(max);
    expect(t.page().scale).toBeLessThan(max * 1.5);
    t.release();
    t.settle();
    expect(t.page().scale).toBeCloseTo(max, 3);
    expect(t.eventsOf(EventType.ZoomSettled).at(-1)?.value).toBeCloseTo(max, 3);
    expect(t.eventsOf(EventType.ZoomLimit).length).toBeGreaterThanOrEqual(1);
  });

  it('springs back to fit above the close scale', () => {
    const t = makeEngine();
    t.pinch(C, 200, 170, 400);
    t.settle();
    expect(t.page().scale).toBeCloseTo(1, 3);
    expect(t.eventsOf(EventType.CloseRequested)).toHaveLength(0);
  });

  it('closes below 0.75 of fit, and when shrinking fast', () => {
    const slow = makeEngine();
    slow.pinch(C, 200, 120, 400);
    expect(slow.eventsOf(EventType.CloseRequested)).toEqual([
      expect.objectContaining({ reason: CloseReason.Pinch }),
    ]);
    const fast = makeEngine();
    fast.pinch(C, 200, 170, 60);
    expect(fast.eventsOf(EventType.CloseRequested)).toHaveLength(1);
  });

  it('reports close progress below fit', () => {
    const t = makeEngine();
    t.pinch(C, 200, 175, 300, { release: false });
    expect(t.out().dismissProgress).toBeCloseTo(0.5, 1);
  });

  it('hands a pinch to the remaining finger without a jump', () => {
    const t = makeEngine();
    t.pinch(C, 100, 200, 300, { release: false });
    const before = t.page();
    t.up(2, [295, 422]);
    t.move([[1, [96, 422]]]);
    const after = t.page();
    expect(Math.abs(after.translateX - before.translateX)).toBeLessThan(2);
    expect(after.scale).toBeCloseTo(before.scale, 3);
  });

  it('reports a zoom limit once per dip below fit', () => {
    const t = makeEngine();
    t.pinch(C, 200, 150, 200, { release: false });
    for (let i = 1; i <= 24; i++) {
      t.now += 8;
      const d = 150 + (50 * i) / 24;
      t.move([
        [1, [195 - d / 2, 422]],
        [2, [195 + d / 2, 422]],
      ]);
    }
    expect(t.eventsOf(EventType.ZoomLimit)).toHaveLength(1);
  });

  it('reports crossing the pinch close scale', () => {
    const t = makeEngine();
    t.pinch(C, 200, 140, 300, { release: false });
    expect(t.eventsOf(EventType.CloseThreshold)).toHaveLength(1);
  });

  it('does not move the photo when one finger of a drifting pinch lifts first', () => {
    const t = makeEngine({ index: 1 });
    t.pinch(C, 100, 200, 300, { release: false, pan: [280, 0] });
    const before = t.screenX();
    expect(before).toBeGreaterThan(60);
    t.up(2, [575, 422]);
    t.now += 8;
    t.move([[1, [376, 422]]]);
    expect(Math.abs(t.screenX() - before)).toBeLessThan(2);
    expect(t.out().pagerPosition).toBe(1);
    t.up(1, [376, 422]);
    t.settle();
    expect(t.out().currentIndex).toBe(1);
    expect(t.page().translateX).toBeCloseTo(0, 1);
  });

  it('turns the page after a drifting pinch once the photo came back to its edge', () => {
    const t = makeEngine({ index: 1 });
    t.pinch(C, 100, 200, 300, { release: false, pan: [280, 0] });
    t.up(2, [575, 422]);
    let x = 375;
    for (let i = 0; i < 40; i++) {
      t.now += 8;
      x -= 10;
      t.move([[1, [x, 422]]]);
    }
    for (let i = 0; i < 70; i++) {
      t.now += 8;
      x += 10;
      t.move([[1, [x, 422]]]);
    }
    expect(t.out().pagerPosition).toBeLessThan(0.9);
  });

  // A wide photo in a tall viewport has room below it, a tall photo in a wide one has room on its right.
  const room = {
    'below': () => {
      const t = makeEngine();
      const edge = () => t.page().translateY + 292.5 * t.page().scale;
      return { t, edge, at: (along: number): Point => [195, along] };
    },
    'to the right of': () => {
      const items: Array<[number, number]> = [[3000, 4000]];
      const t = makeEngine({ width: 844, height: 390, items });
      const edge = () => t.page().translateX + 292.5 * t.page().scale;
      return { t, edge, at: (along: number): Point => [along, 195] };
    },
  };

  it.each(['below', 'to the right of'] as const)(
    'grows a photo from its nearest edge when the pinch starts %s it',
    (side) => {
      const { t, edge, at } = room[side]();
      expect(edge()).toBeCloseTo(568.25, 1);
      t.pinch(at(700), 100, 300, 300, { release: false });
      expect(t.page().scale).toBeCloseTo(3, 1);
      expect(edge()).toBeCloseTo(568.25, 1);
    }
  );

  it.each(['below', 'to the right of'] as const)(
    'does not move a photo that a pinch from %s it carried off screen when a finger lifts',
    (side) => {
      const { t, edge, at } = room[side]();
      const [px, py] = [at(0)[0] - at(780)[0], at(0)[1] - at(780)[1]];
      t.pinch(at(800), 100, 380, 400, { release: false, pan: [px, py] });
      const before = edge();
      expect(before).toBeLessThan(10);
      t.up(2, [at(20)[0] + 190, at(20)[1]]);
      expect(edge()).toBeCloseTo(before, 2);
      t.release();
      t.settle();
      expect(edge()).toBeCloseTo(844, 0);
    }
  );

  it('closes on a fast pinch in that arrives after a newer frame', () => {
    const t = makeEngine();
    t.now = 200;
    t.frame();
    const send = (phase: PointerPhase, d: number, ms: number, ids = [1, 2]) =>
      t.engine.pointer(
        phase,
        ids.map((id) => ({
          id,
          x: 195 + (id === 1 ? -d : d) / 2,
          y: 422,
          time: ms / 1000,
        }))
      );
    send(PointerPhase.Down, 200, 100);
    for (let i = 1; i <= 7; i++) {
      send(PointerPhase.Move, 200 - (30 * i) / 7, 100 + (60 * i) / 7);
    }
    send(PointerPhase.Up, 170, 160, [1]);
    send(PointerPhase.Up, 170, 160, [2]);
    t.settle();
    expect(t.eventsOf(EventType.CloseRequested)).toHaveLength(1);
  });
});
