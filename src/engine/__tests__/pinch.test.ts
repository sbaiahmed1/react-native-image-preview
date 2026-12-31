import { makeEngine, type Point, type TestEngine } from './harness';
import { Command, EventType, CloseReason, PointerPhase } from '../types';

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

  it('springs back to max around the middle of the screen when the system cancels it', () => {
    const t = makeEngine();
    // The point of the photo that shows in the middle of the screen.
    const middle = () => {
      const { scale, translateX, translateY } = t.page();
      return { x: (195 - translateX) / scale, y: (422 - translateY) / scale };
    };
    t.pinch([120, 380], 50, 400, 400, { release: false });
    const before = middle();
    t.cancel();
    t.settle();
    expect(t.page().scale).toBeCloseTo(t.engine.fitInfo(0).maxScale, 3);
    expect(middle().x).toBeCloseTo(before.x, 2);
    expect(middle().y).toBeCloseTo(before.y, 2);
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
    const zoomed = makeEngine();
    zoomed.pinch(C, 100, 300, 300);
    zoomed.pinch(C, 200, 100, 60);
    expect(zoomed.eventsOf(EventType.CloseRequested)).toHaveLength(0);
  });

  it('reports close progress below fit', () => {
    const t = makeEngine();
    t.pinch(C, 200, 175, 300, { release: false });
    expect(t.out().dismissProgress).toBeCloseTo(0.5, 1);
  });

  it('fades the backdrop and hides the chrome while a pinch takes the photo below fit', () => {
    const t = makeEngine();
    t.pinch([195, 422], 200, 170, 200, { release: false });
    expect(t.out().dismissProgress).toBeCloseTo(0.6, 2);
    expect(t.out().backdropOpacity).toBeCloseTo(1 - 0.6 / 1.5, 2);
    t.advance(50);
    expect(t.out().chromeVisibility).toBe(0);
    t.release();
    t.settle();
    expect(t.out()).toMatchObject({ backdropOpacity: 1, chromeVisibility: 1 });
  });

  it('keeps the backdrop where a pinch left it when that pinch closes', () => {
    const t = makeEngine();
    t.pinch([195, 422], 200, 120, 200);
    const before = t.out().backdropOpacity;
    expect(before).toBeCloseTo(1 - 1 / 1.5, 2);
    t.advance(8);
    expect(Math.abs(t.out().backdropOpacity - before)).toBeLessThan(0.1);
  });

  it('never lets the close progress jump when a pinch below fit is released and caught', () => {
    const t = makeEngine();
    t.pinch([195, 422], 200, 170, 200, { release: false });
    const held = t.out().dismissProgress;
    t.release();
    expect(t.out().dismissProgress).toBeCloseTo(held, 2);
    t.advance(60);
    const before = t.out();
    t.down(1, [195, 422]);
    expect(t.out().dismissProgress).toBeCloseTo(before.dismissProgress, 2);
    expect(t.out().backdropOpacity).toBeCloseTo(before.backdropOpacity, 2);
    t.advance(50);
    expect(t.out().dismissProgress).toBeCloseTo(before.dismissProgress, 2);
    t.release();
    t.settle();
    expect(t.out()).toMatchObject({ dismissProgress: 0, backdropOpacity: 1 });
  });

  it('takes the close progress back step by step as the photo grows back to fit', () => {
    const t = makeEngine();
    t.pinch(C, 200, 170, 200);
    let last = t.out().dismissProgress;
    while (t.frame()) {
      const step = last - t.out().dismissProgress;
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThan(0.05);
      last = t.out().dismissProgress;
      t.now += 1000 / 120;
    }
    expect(t.out().dismissProgress).toBe(0);
  });

  /** How close the viewer is to closing, and what is left of the backdrop and the chrome. */
  const fades = (t: TestEngine) => {
    const { dismissProgress, backdropOpacity, chromeVisibility } = t.out();
    return [dismissProgress, backdropOpacity, chromeVisibility];
  };
  const OPEN = [0, 1, 1];

  const expectSameFades = (t: TestEngine, before: number[]) =>
    fades(t).forEach((value, i) => expect(value).toBeCloseTo(before[i]!, 3));

  it('does not fade when a pinch cannot close the viewer', () => {
    const t = makeEngine({ config: { pinchToCloseEnabled: 0 } });
    t.pinch(C, 200, 120, 200, { release: false });
    expect(t.page().scale).toBeLessThan(0.9);
    expect(fades(t)).toEqual(OPEN);
    t.release();
    t.advance(50);
    expect(t.page().scale).toBeLessThan(0.99);
    expect(fades(t)).toEqual(OPEN);
    t.settle();
    expect(t.page().scale).toBe(1);
    expect(t.eventsOf(EventType.CloseRequested)).toHaveLength(0);
  });

  it('fades with the fingers under Reduce Motion too', () => {
    const t = makeEngine();
    t.engine.setReduceMotion(true);
    t.pinch(C, 200, 190, 200, { release: false });
    expect(t.out().backdropOpacity).toBeCloseTo(1 - 0.2 / 1.5, 3);
  });

  it('fades on top of a close drag that still springs back', () => {
    const pinched = (pinchToCloseEnabled: number) => {
      const t = makeEngine({ config: { pinchToCloseEnabled } });
      t.drag([195, 300], [195, 450], 300, { holdMs: 100 });
      t.advance(140);
      t.pinch(C, 200, 194, 40, { release: false });
      return t.out();
    };
    // A pinch that cannot close leaves the fade of the drag alone.
    const drag = pinched(0);
    const both = pinched(1);
    const p = both.dismissProgress;
    expect(drag.dismissProgress).toBeGreaterThan(0.05);
    expect(p).toBeGreaterThan(drag.dismissProgress);
    expect(both.backdropOpacity).toBeCloseTo(
      drag.backdropOpacity * (1 - p / 1.5),
      4
    );
  });

  const command = (which: Command) => (t: TestEngine) =>
    t.engine.command(which, 0, t.now / 1000);

  it.each<[string, (t: TestEngine) => void]>([
    [
      'a finger taps',
      (t) => {
        t.down(1, C);
        t.up(1, C);
      },
    ],
    ['a command zooms in', command(Command.ZoomIn)],
    ['a command resets the zoom', command(Command.ResetZoom)],
    ['a command turns the page', command(Command.Next)],
    ['a command closes the viewer', command(Command.Close)],
  ])('does not jump when %s on the way back to fit', (_, run) => {
    const t = makeEngine();
    t.pinch(C, 200, 170, 200);
    t.advance(60);
    const before = fades(t);
    expect(before[0]).toBeGreaterThan(0.1);
    run(t);
    expectSameFades(t, before);
  });

  it('ends the fade without a visible step when a finger lands near its end', () => {
    const steps: number[] = [];
    for (let ms = 0; ms <= 400; ms += 5) {
      const t = makeEngine();
      t.pinch(C, 200, 170, 200);
      t.advance(ms);
      const before = t.out().backdropOpacity;
      t.down(1, C);
      steps.push(t.out().backdropOpacity - before);
    }
    expect(Math.max(...steps)).toBeGreaterThan(0);
    expect(Math.max(...steps)).toBeLessThan(0.05);
  });

  it('does not fade while one finger zooms below fit, nor jump when a pinch goes on from there', () => {
    const t = makeEngine();
    t.tap(C);
    t.advance(60);
    t.drag(C, [195, 387], 200, { release: false });
    expect(t.page().scale).toBeLessThan(0.9);
    expect(fades(t)).toEqual(OPEN);
    t.release();
    t.advance(20);
    t.pinch(C, 200, 199, 20, { release: false });
    expect(t.page().scale).toBeLessThan(0.95);
    expect(t.out().dismissProgress).toBeLessThan(0.05);
    t.move([
      [1, [100, 422]],
      [2, [290, 422]],
    ]);
    expect(t.out().dismissProgress).toBeGreaterThan(0.1);
  });

  it('waits with the next photo until the fade of the one that leaves is over', () => {
    const t = makeEngine();
    t.pinch(C, 200, 170, 200);
    t.engine.command(Command.Next, 0, t.now / 1000);
    t.advance(120);
    const start = fades(t);
    expect(start[1]).toBeLessThan(0.95);
    t.down(1, [150, 422]);
    t.down(2, [240, 422]);
    t.move([
      [1, [130, 422]],
      [2, [260, 422]],
    ]);
    expectSameFades(t, start);
    t.advance(400);
    t.move([
      [1, [120, 422]],
      [2, [270, 422]],
    ]);
    t.move([
      [1, [70, 422]],
      [2, [320, 422]],
    ]);
    expect(t.page(1).scale).toBeCloseTo(250 / 150, 2);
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

  it.each<[string, (t: TestEngine) => void, number, number]>([
    [
      'at fit',
      (t) => {
        t.drag([350, 422], [150, 422], 120);
        t.advance(50);
      },
      156,
      -1,
    ],
    [
      'at its maximum',
      (t) => {
        // At its left edge, then pushed past it.
        t.pinch(C, 40, 380, 300, { pan: [1000, 0] });
        t.settle();
        t.drag([60, 422], [180, 422], 200, { holdMs: 100 });
        t.advance(16);
      },
      165,
      1,
    ],
  ])(
    'reports a zoom limit when fingers pass it, not when they rest on a photo %s over a moving strip',
    (_, start, x, way) => {
      const t = makeEngine({ index: 1 });
      start(t);
      expect(t.out().needsFrame).toBe(true);
      t.events.length = 0;
      const fingers = (from: number, apart: number) =>
        t.move([
          [1, [from - apart, 400]],
          [2, [from + 110 + apart, 440]],
        ]);
      t.down(1, [x, 400]);
      t.down(2, [x + 110, 440]);
      fingers(x + 12, 0);
      const { scale } = t.page();
      t.advance(600);
      expect(t.page().scale).toBeCloseTo(scale, 5);
      expect(t.out().pagerPosition).toBe(t.out().currentIndex);
      expect(t.eventsOf(EventType.ZoomLimit)).toHaveLength(0);
      for (let i = 1; i <= 40; i++) {
        t.now += 8;
        fingers(x + 12, (way * i) / 4);
      }
      expect(t.eventsOf(EventType.ZoomLimit)).toHaveLength(1);
    }
  );

  /** Two fingers that take the photo to a scale. They are base points apart at fit. */
  const pinchTo = (t: TestEngine, base: number) => (scale: number) => {
    t.now += 8;
    t.move([
      [1, [195 - (base * scale) / 2, 422]],
      [2, [195 + (base * scale) / 2, 422]],
    ]);
  };

  it.each<[string, (t: TestEngine) => (scale: number) => void, number]>([
    [
      'two fingers at fit',
      (t) => {
        t.pinch(C, 200, 210, 50, { release: false });
        return pinchTo(t, 200);
      },
      -1,
    ],
    [
      'two fingers at the maximum',
      (t) => {
        t.pinch(C, 60, 330, 300, { release: false });
        return pinchTo(t, 60);
      },
      1,
    ],
    [
      'one finger at fit',
      (t) => {
        t.tap(C);
        t.advance(60);
        t.drag(C, [195, 432], 50, { release: false });
        return (scale) => {
          t.now += 8;
          t.move([[1, [195, 422 + Math.log(scale) / 0.008]]]);
        };
      },
      -1,
    ],
  ])(
    'reports a zoom limit again only after %s came back well inside it',
    (_, start, way) => {
      const t = makeEngine();
      const zoomTo = start(t);
      const limit = way > 0 ? t.engine.fitInfo(0).maxScale : 1;
      // Goes past the limit by a share of it, or stays inside with a negative one.
      const past = (share: number) => {
        zoomTo(limit * (1 + way * share));
        return t.eventsOf(EventType.ZoomLimit).length;
      };
      expect(past(-0.03)).toBe(0);
      expect(past(0.003)).toBe(1);
      for (let i = 0; i < 10; i++) {
        past(-0.003);
        expect(past(0.003)).toBe(1);
      }
      past(-0.015);
      expect(past(0.003)).toBe(1);
      past(-0.025);
      expect(past(0.003)).toBe(2);
    }
  );

  it('reports a zoom limit in the next pinch again, but not for a photo caught past it', () => {
    const t = makeEngine();
    const reports = () => t.eventsOf(EventType.ZoomLimit).length;
    t.pinch(C, 200, 170, 200);
    t.settle();
    expect(reports()).toBe(1);
    t.pinch(C, 200, 170, 200);
    expect(reports()).toBe(2);
    t.advance(60);
    expect(t.page().scale).toBeLessThan(0.98);
    t.pinch(C, 200, 201, 20, { release: false });
    let apart = 201;
    const spread = (by: number) => {
      apart += by;
      t.now += 8;
      t.move([
        [1, [195 - apart / 2, 422]],
        [2, [195 + apart / 2, 422]],
      ]);
    };
    while (t.page().scale <= 1) spread(0.5);
    spread(-10);
    expect(t.page().scale).toBeLessThan(0.98);
    expect(reports()).toBe(2);
  });

  it('reports crossing the pinch close scale', () => {
    const t = makeEngine();
    t.pinch(C, 200, 140, 300, { release: false });
    expect(t.eventsOf(EventType.CloseThreshold)).toHaveLength(1);
  });

  it('reports the close scale at once every time it is passed, and the way back only well above it', () => {
    const t = makeEngine();
    t.pinch(C, 200, 160, 200, { release: false });
    const zoomTo = pinchTo(t, 200);
    const reportsAt = (scale: number) => {
      zoomTo(scale);
      return t.eventsOf(EventType.CloseThreshold).length;
    };
    const tremble = (scale: number) => {
      for (let i = 0; i < 10; i++) {
        reportsAt(scale - 0.004);
        reportsAt(scale + 0.004);
      }
      return t.eventsOf(EventType.CloseThreshold).length;
    };
    expect(reportsAt(0.751)).toBe(0);
    expect(reportsAt(0.749)).toBe(1);
    expect(tremble(0.75)).toBe(1);
    expect(reportsAt(0.769)).toBe(1);
    expect(reportsAt(0.771)).toBe(2);
    expect(tremble(0.77)).toBe(2);
    expect(reportsAt(0.751)).toBe(2);
    expect(reportsAt(0.749)).toBe(3);
    expect(tremble(0.75)).toBe(3);
  });

  it('reported the close scale before every release that closes, however the fingers wander around it', () => {
    let closed = 0;
    for (let run = 1; run <= 100; run++) {
      const t = makeEngine();
      t.pinch(C, 200, 160, 100, { release: false });
      const zoomTo = pinchTo(t, 200);
      for (let i = 1; i <= 30; i++) {
        zoomTo(0.75 + 0.03 * Math.sin(i * run * 0.37));
      }
      // Fingers that rest have no speed, so only the scale decides.
      t.advance(100);
      const last = t.eventsOf(EventType.CloseThreshold).at(-1);
      t.release();
      if (t.eventsOf(EventType.CloseRequested).length === 0) continue;
      closed++;
      expect(last?.value).toBeLessThan(0.75);
    }
    expect(closed).toBeGreaterThan(30);
  });

  it('reports the close scale in the next pinch too when the last one let go just above it', () => {
    const t = makeEngine();
    const reports = () => t.eventsOf(EventType.CloseThreshold).length;
    t.pinch(C, 200, 140, 200, { release: false });
    pinchTo(t, 200)(0.76);
    t.release();
    t.settle();
    expect(t.page().scale).toBe(1);
    expect(reports()).toBe(1);
    t.pinch(C, 200, 149, 200, { release: false });
    expect(reports()).toBe(2);
  });

  it('does not report the close scale for a photo that is caught below it', () => {
    const t = makeEngine();
    const reports = () => t.eventsOf(EventType.CloseThreshold).length;
    t.pinch(C, 200, 120, 200, { release: false });
    t.cancel();
    t.advance(16);
    t.pinch(C, 200, 202, 20, { release: false });
    expect(t.out().dismissProgress).toBe(1);
    expect(reports()).toBe(1);
    t.move([
      [1, [40, 422]],
      [2, [350, 422]],
    ]);
    expect(t.out().dismissProgress).toBeLessThan(0.9);
    expect(reports()).toBe(2);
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

  /** The point of the current photo that shows at a point on screen. */
  const under = (t: TestEngine, [x, y]: Point) => {
    const { scale, translateY } = t.page();
    return [(x - t.screenX()) / scale, (y - translateY) / scale];
  };

  it.each<[string, (t: TestEngine) => void, number]>([
    [
      'was pushed past its edge',
      (t) => {
        t.pinch(C, 100, 200, 300);
        t.settle();
        t.drag([60, 422], [355, 422], 300, { holdMs: 60 });
      },
      4,
    ],
    ['arrives by a swipe', (t) => t.drag([350, 422], [150, 422], 120), 2],
    [
      'springs back from a close drag',
      (t) => t.drag([195, 380], [195, 500], 300, { holdMs: 100 }),
      2,
    ],
  ])('pinches a photo at once when it %s', (_, move, zoomed) => {
    const t = makeEngine({ index: 1 });
    move(t);
    t.advance(50);
    expect(t.out().needsFrame).toBe(true);
    t.pinch(C, 100, 130, 40, { release: false });
    const pinned = under(t, C);
    for (let d = 135; d <= 200; d += 5) {
      t.now += 10;
      t.move([
        [1, [C[0] - d / 2, C[1]]],
        [2, [C[0] + d / 2, C[1]]],
      ]);
      expect(under(t, C)[0]).toBeCloseTo(pinned[0]!, 1);
      expect(under(t, C)[1]).toBeCloseTo(pinned[1]!, 1);
    }
    t.advance(400);
    expect(under(t, C)[0]).toBeCloseTo(pinned[0]!, 1);
    expect(t.page().scale / zoomed).toBeGreaterThan(0.85);
    expect(t.out().pagerPosition).toBe(t.out().currentIndex);
    t.release();
    t.settle();
    expect(t.page().scale / zoomed).toBeGreaterThan(0.85);
  });

  it('pinches the next photo once it is under the fingers, not while it is off screen', () => {
    const t = makeEngine({ index: 1 });
    t.engine.command(Command.Next, 0, 0);
    t.advance(20);
    t.pinch(C, 100, 130, 40, { release: false });
    expect(t.page(1).scale).toBe(1);
    expect(t.page(2).scale).toBe(1);
    t.advance(500);
    expect(t.out().pagerPosition).toBe(2);
    expect(t.page(2).translateX).toBe(0);
    for (let d = 130; d <= 200; d += 5) {
      t.now += 10;
      t.move([
        [1, [C[0] - d / 2, C[1]]],
        [2, [C[0] + d / 2, C[1]]],
      ]);
    }
    expect(t.page(2).scale).toBeGreaterThan(1.3);
  });

  it('pinches the next photo while a zoomed one leaves', () => {
    const t = makeEngine({ index: 1 });
    t.pinch(C, 100, 200, 300);
    t.settle();
    t.drag([380, 422], [80, 422], 150);
    t.advance(60);
    expect(t.out().currentIndex).toBe(2);
    const before = t.page(1);
    expect(before.scale).toBeCloseTo(2, 2);
    t.pinch(C, 100, 150, 80, { release: false });
    expect(t.out().pagerPosition).toBeLessThan(2);
    expect(t.page(1)).toEqual(before);
    expect(t.page(2).scale).toBeCloseTo(1.5, 1);
    t.release();
    t.settle();
    expect(t.page(1).scale).toBe(1);
    expect(t.page(2).scale).toBeCloseTo(1.5, 1);
  });

  it('lets a photo that leaves finish springing back before the next one zooms', () => {
    const t = makeEngine();
    t.drag([195, 300], [195, 480], 300, { holdMs: 100 });
    t.engine.command(Command.Next, 0, t.now / 1000);
    t.advance(100);
    const before = t.page(0).translateY - 275.75;
    expect(before).toBeGreaterThan(30);
    t.pinch(C, 100, 125, 16, { release: false });
    expect(t.page(0).translateY - 275.75).toBeGreaterThan(before / 2);
    expect(t.page(1).scale).toBe(1);
  });

  it('forgets how a zoomed photo left when the list or the viewer changes', () => {
    const start = () => {
      const t = makeEngine({ index: 1 });
      t.pinch(C, 100, 200, 300);
      t.settle();
      t.drag([380, 422], [80, 422], 150);
      t.advance(60);
      t.pinch(C, 100, 150, 80, { release: false });
      expect(t.page(1).scale).toBeCloseTo(2, 2);
      return t;
    };
    const renumbered = start();
    const before = renumbered.page(1);
    renumbered.engine.setItems(8, 5);
    expect(renumbered.page(4)).toEqual({ ...before, index: 4 });
    const replaced = start();
    replaced.engine.setItems(5, 2, true);
    expect(replaced.page(1).scale).toBe(1);
    const reopened = start();
    reopened.engine.command(Command.Close, 0, reopened.now / 1000);
    reopened.settle();
    expect(reopened.eventsOf(EventType.Closed)).toHaveLength(1);
    reopened.engine.openWithoutTrigger(reopened.now / 1000);
    expect(reopened.page(1).scale).toBe(1);
  });

  it('reports the photo that comes in before its zoom', () => {
    const t = makeEngine({ index: 1 });
    t.drag([350, 422], [150, 422], 120);
    t.advance(60);
    expect(t.eventsOf(EventType.IndexChanged)).toHaveLength(0);
    t.pinch(C, 100, 130, 40, { release: false });
    expect(t.eventsOf(EventType.IndexChanged)).toEqual([
      expect.objectContaining({ index: 2 }),
    ]);
    t.release();
    t.settle();
    expect(t.events.map((event) => [event.type, event.index])).toEqual([
      [EventType.IndexChanged, 2],
      [EventType.ZoomSettled, 2],
    ]);
  });

  it('turns the strip loose for a pinch after a long press', () => {
    const t = makeEngine({ index: 1 });
    t.drag([350, 422], [150, 422], 120);
    t.advance(60);
    t.down(1, [145, 422]);
    t.advance(600);
    expect(t.eventsOf(EventType.LongPress)).toHaveLength(1);
    expect(t.out().pagerPosition).toBeLessThan(2);
    t.down(2, [245, 422]);
    t.advance(400);
    expect(t.out().pagerPosition).toBe(2);
  });

  it('turns a push past the edge into a pinch when a second finger lands', () => {
    const t = makeEngine({ index: 1 });
    t.pinch(C, 100, 200, 300);
    t.settle();
    t.drag([60, 422], [355, 422], 300, { release: false });
    const before = t.screenX();
    t.down(2, [255, 422]);
    expect(t.screenX()).toBeCloseTo(before, 1);
    for (let i = 1; i <= 30; i++) {
      t.now += 8;
      t.move([[2, [255 - i * 3, 422]]]);
    }
    expect(t.page().scale).toBeGreaterThan(3);
    t.advance(300);
    expect(t.out().pagerPosition).toBe(1);
  });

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
