import { makeEngine, THUMBNAIL, type Point, type TestEngine } from './harness';
import {
  BackPhase,
  Claim,
  CloseReason,
  Command,
  EventType,
  TransitionPhase,
  type TriggerRect,
} from '../types';

const trigger = {
  drawn: { x: 20, y: 100, width: 120, height: 90 },
  clip: { x: 20, y: 100, width: 90, height: 90 },
  cornerRadius: 12,
};
const s0 = 120 / 390;

describe('transitions', () => {
  it('opens from the thumbnail and lands at fit', () => {
    const t = makeEngine();
    t.engine.openFrom(trigger, t.now / 1000);
    t.frame();
    const first = t.out();
    expect(first.transitionPhase).toBe(TransitionPhase.Opening);
    expect(t.page().scale).toBeCloseTo(s0, 2);
    expect(first.clipRect.width).toBeCloseTo(90 / s0, 0);
    expect(first.cornerRadius).toBeGreaterThan(11);
    expect(first.chromeVisibility).toBe(0);
    t.settle();
    const last = t.out();
    expect(t.page()).toEqual({
      index: 0,
      scale: 1,
      translateX: 0,
      translateY: 275.75,
    });
    expect(last.clipRect).toEqual({ x: 0, y: 0, width: 390, height: 292.5 });
    expect(last.cornerRadius).toBe(0);
    expect(last.backdropOpacity).toBe(1);
    expect(last.chromeVisibility).toBe(1);
    expect(t.eventsOf(EventType.Opened)).toHaveLength(1);
  });

  it('fades in without a trigger', () => {
    const t = makeEngine();
    t.engine.openWithoutTrigger(t.now / 1000);
    t.frame();
    expect(t.out().contentOpacity).toBeLessThan(0.2);
    t.settle();
    expect(t.out().contentOpacity).toBe(1);
  });

  it.each<[string, (t: TestEngine) => void]>([
    ['from a thumbnail', (t) => t.engine.openFrom(trigger, 0)],
    ['without a thumbnail', (t) => t.engine.openWithoutTrigger(0)],
  ])('fades in without growing under Reduce Motion, %s', (_, open) => {
    const t = makeEngine();
    t.engine.setReduceMotion(true);
    open(t);
    t.advance(100);
    expect(t.page()).toMatchObject({ scale: 1, translateY: 275.75 });
    expect(t.out().contentOpacity).toBeCloseTo(0.5, 1);
    expect(t.eventsOf(EventType.Opened)).toHaveLength(0);
    t.advance(110);
    expect(t.out()).toMatchObject({ contentOpacity: 1, needsFrame: false });
    expect(t.eventsOf(EventType.Opened)).toHaveLength(1);
  });

  it('fades out where it is under Reduce Motion, also with a thumbnail to land on', () => {
    const t = makeEngine();
    t.engine.setReduceMotion(true);
    t.drag([195, 300], [195, 540], 600, { holdMs: 100 });
    t.engine.setCloseTarget(THUMBNAIL);
    const before = t.page();
    t.frame();
    t.advance(100);
    expect(t.page()).toEqual(before);
    expect(t.out().contentOpacity).toBeCloseTo(0.5, 1);
    expect(t.eventsOf(EventType.Closed)).toHaveLength(0);
    t.advance(110);
    expect(t.page()).toEqual(before);
    expect(t.out()).toMatchObject({ contentOpacity: 0, backdropOpacity: 0 });
    t.advance(1000);
    expect(t.eventsOf(EventType.Closed)).toHaveLength(1);
  });

  it('closes onto the target after a committed swipe', () => {
    const t = makeEngine();
    t.drag([195, 300], [195, 540], 600, { holdMs: 100 });
    t.engine.setCloseTarget(trigger);
    t.settle();
    expect(t.page().scale).toBeCloseTo(s0, 2);
    expect(t.page().translateX).toBeCloseTo(20, 0);
    expect(t.out().cornerRadius).toBeCloseTo(12, 1);
    expect(t.out().backdropOpacity).toBe(0);
    expect(t.eventsOf(EventType.Closed)).toHaveLength(1);
  });

  it('follows and closes on predictive back', () => {
    const t = makeEngine();
    t.engine.back(BackPhase.Start, 0, t.now / 1000);
    t.engine.back(BackPhase.Progress, 0.5, t.now / 1000);
    t.frame();
    expect(t.page().scale).toBeCloseTo(0.95, 3);
    expect(t.out().backdropOpacity).toBeCloseTo(0.75, 3);
    t.engine.back(BackPhase.Cancel, 0, t.now / 1000);
    t.settle();
    expect(t.page().scale).toBe(1);
    t.engine.back(BackPhase.Start, 0, t.now / 1000);
    t.engine.back(BackPhase.Commit, 1, t.now / 1000);
    expect(t.engine.drainEvents().map((e) => e.reason)).toContain(
      CloseReason.Back
    );
  });

  it('lands the open flight when a finger arrives near its end', () => {
    const t = makeEngine();
    t.engine.openFrom(trigger, 0);
    t.advance(300);
    expect(t.eventsOf(EventType.Opened)).toHaveLength(0);
    t.down(1, [300, 422]);
    expect(t.eventsOf(EventType.Opened)).toHaveLength(1);
    expect(t.page().scale).toBe(1);
  });

  it('keeps a swipe that starts during the open flight', () => {
    const t = makeEngine();
    t.engine.openFrom(trigger, 0);
    t.advance(200);
    t.drag([340, 422], [140, 422], 200);
    t.settle();
    expect(t.out().currentIndex).toBe(1);
  });

  it('moves the strip as soon as the flight lands under a swipe', () => {
    const t = makeEngine();
    t.engine.openFrom(THUMBNAIL, 0);
    t.advance(200);
    t.down(1, [340, 422]);
    let travel = 0;
    // 300 points per second.
    const swipe = () => {
      travel += 2.5;
      t.now += 1000 / 120;
      t.move([[1, [340 - travel, 422]]]);
    };
    while (t.out().transitionPhase === TransitionPhase.Opening) swipe();
    const landed = travel;
    expect(t.page()).toMatchObject({ scale: 1, translateX: 0 });
    expect(t.out().pagerPosition).toBe(0);
    while (t.out().pagerPosition === 0 && travel < landed + 50) swipe();
    expect(travel - landed).toBe(2.5);
    expect(t.out().pagerPosition).toBeCloseTo(2.5 / 410, 5);
  });

  it.each<[string, Point, Point, number | 'closed']>([
    ['a small move the other way', [20, 0], [-60, -6], 2],
    ['a long move the other way', [110, 0], [-60, -6], 2],
    ['a move up or down', [0, 40], [-60, -6], 2],
    ['a move to the side', [60, 0], [6, 60], 'closed'],
  ])(
    'does what a flick says after %s during the opening',
    (_, before, flick, result) => {
      const t = makeEngine({ index: 1 });
      t.engine.openFrom(THUMBNAIL, 0);
      t.advance(60);
      let at: Point = [195, 422];
      t.down(1, at);
      const go = (way: Point, steps: number) => {
        for (let i = 0; i < steps; i++) {
          at = [at[0] + way[0] / steps, at[1] + way[1] / steps];
          t.now += 16;
          t.move([[1, at]]);
        }
      };
      go(before, 5);
      t.advance(500);
      go(flick, 3);
      t.up(1, at);
      const closed = t.eventsOf(EventType.CloseRequested).length > 0;
      t.settle();
      expect(closed ? 'closed' : t.out().currentIndex).toBe(result);
    }
  );

  it('waits for a real move when a finger that moved during the opening only trembles', () => {
    const t = makeEngine({ index: 1 });
    t.engine.openFrom(THUMBNAIL, 0);
    t.advance(60);
    t.down(1, [195, 422]);
    t.now += 50;
    t.move([[1, [195, 462]]]);
    t.advance(500);
    t.move([[1, [196, 464]]]);
    expect(t.out().claim).toBe(Claim.Undecided);
    t.now += 16;
    t.move([[1, [183, 463]]]);
    expect(t.out().claim).toBe(Claim.Claimed);
    t.now += 16;
    t.move([[1, [173, 463]]]);
    expect(t.out().pagerPosition).toBeCloseTo(1 + 10 / 410, 5);
  });

  it('forgets a move during the opening when the screen reports touches 480 times a second', () => {
    const t = makeEngine({ index: 1 });
    t.engine.openFrom(THUMBNAIL, 0);
    t.advance(60);
    t.down(1, [195, 422]);
    t.now += 50;
    t.move([[1, [195, 462]]]);
    for (let i = 0; i < 240; i++) {
      t.now += 1000 / 480;
      t.move([[1, [195 + (i % 2) / 2, 462]]]);
    }
    expect(t.eventsOf(EventType.Opened)).toHaveLength(1);
    expect(t.out().claim).toBe(Claim.Undecided);
    for (const x of [175, 155, 135]) {
      t.now += 16;
      t.move([[1, [x, 460]]]);
    }
    t.up(1, [135, 460]);
    t.settle();
    expect(t.eventsOf(EventType.CloseRequested)).toHaveLength(0);
    expect(t.out().currentIndex).toBe(2);
  });

  it.each<[string, (t: TestEngine) => void]>([
    ['it rested through the opening', (t) => t.advance(700)],
    [
      'a frame with a wrong time ended the opening',
      (t) => {
        t.engine.frame(1e6);
        t.advance(100);
      },
    ],
  ])('claims a slow finger after 10 points when %s', (_, open) => {
    const t = makeEngine({ index: 1 });
    t.engine.openFrom(THUMBNAIL, 0);
    t.advance(100);
    t.down(1, [195, 422]);
    open(t);
    expect(t.eventsOf(EventType.Opened)).toHaveLength(1);
    // 100 points per second.
    let travel = 0;
    while (t.out().claim === Claim.Undecided && travel < 100) {
      travel += 1;
      t.now += 10;
      t.move([[1, [195 - travel, 422]]]);
    }
    expect(travel).toBe(11);
  });

  it('turns the page back when a swipe runs into the open viewer and is flicked back', () => {
    const t = makeEngine({ index: 1 });
    t.engine.openFrom(THUMBNAIL, 0);
    t.advance(200);
    let x = 300;
    t.down(1, [x, 422]);
    const go = (step: number) => {
      x += step;
      t.now += 8;
      t.move([[1, [x, 422]]]);
    };
    while (t.out().transitionPhase === TransitionPhase.Opening) go(-12);
    for (let i = 0; i < 8; i++) go(12);
    t.up(1, [x, 422]);
    t.settle();
    expect(t.out().currentIndex).toBe(0);
  });

  it.each<
    [
      string,
      number,
      (t: TestEngine, d: number) => void,
      (t: TestEngine) => number,
    ]
  >([
    [
      'a page swipe',
      8,
      (t, d) => t.move([[1, [340 - d, 422]]]),
      (t) => t.screenX(),
    ],
    [
      'a close drag',
      8,
      (t, d) => t.move([[1, [340, 422 + d]]]),
      (t) => t.page().translateY,
    ],
    [
      'a pinch',
      0.03,
      (t, d) => {
        t.move([
          [1, [340 + d / 4, 422]],
          [2, [240 - d / 4, 422]],
        ]);
      },
      (t) => t.page().scale,
    ],
  ])(
    'does not jump when the flight lands under %s',
    (name, limit, move, read) => {
      const t = makeEngine();
      t.engine.openFrom(THUMBNAIL, 0);
      t.advance(200);
      t.down(1, [340, 422]);
      if (name === 'a pinch') t.down(2, [240, 422]);
      let largest = 0;
      let last: number | undefined;
      for (let i = 1; i <= 40; i++) {
        t.now += 10;
        move(t, i * 7);
        const value = read(t);
        if (last !== undefined)
          largest = Math.max(largest, Math.abs(value - last));
        const landed = t.out().transitionPhase === TransitionPhase.None;
        last = landed ? value : undefined;
      }
      expect(largest).toBeGreaterThan(0);
      expect(largest).toBeLessThan(limit);
    }
  );

  it('reports no tap or long press for a finger that was down during the flight', () => {
    const t = makeEngine();
    t.engine.openFrom(trigger, 0);
    t.advance(100);
    t.down(1, [195, 422]);
    t.advance(1200);
    t.up(1, [195, 422]);
    t.advance(400);
    expect(t.events.map((e) => e.type)).toEqual([EventType.Opened]);
  });

  it('does not count a swipe that ends with the flight as the first tap of two', () => {
    const t = makeEngine();
    t.engine.openFrom(trigger, 0);
    t.advance(100);
    t.drag([95, 422], [195, 422], 100, { release: false });
    t.advance(500);
    t.up(1, [195, 422]);
    t.advance(60);
    t.tap([95, 422]);
    t.advance(400);
    expect(t.page().scale).toBe(1);
  });

  it('does not count a finger that slid a little during the flight as the first tap of two', () => {
    const t = makeEngine();
    t.engine.openFrom(trigger, 0);
    t.advance(100);
    t.down(1, [180, 422]);
    t.now += 50;
    t.move([[1, [195, 422]]]);
    t.advance(500);
    t.up(1, [195, 422]);
    t.advance(60);
    t.tap([180, 422]);
    t.advance(400);
    expect(t.page().scale).toBe(1);
    expect(t.eventsOf(EventType.SingleTap)).toHaveLength(1);
  });

  it('sends no Opened after CloseRequested when another command follows', () => {
    const t = makeEngine();
    t.engine.openFrom(trigger, 0);
    t.advance(300);
    t.engine.command(Command.Close, 0, t.now / 1000);
    t.engine.command(Command.Next, 0, t.now / 1000);
    t.settle();
    expect(t.events.map((e) => e.type)).toEqual([
      EventType.CloseRequested,
      EventType.Closed,
    ]);
  });

  it('sends no Opened after CloseRequested when the size changes', () => {
    const t = makeEngine();
    t.engine.openFrom(trigger, 0);
    t.advance(80);
    t.engine.command(Command.Close, 0, t.now / 1000);
    t.engine.setViewport(844, 390);
    t.settle();
    expect(t.events.map((e) => e.type)).toEqual([
      EventType.CloseRequested,
      EventType.Closed,
    ]);
  });

  it('ignores a close target set before the close is requested', () => {
    const t = makeEngine();
    t.engine.setCloseTarget(THUMBNAIL);
    t.advance(50);
    t.engine.command(Command.Close, 0, t.now / 1000);
    t.settle();
    expect(t.page().scale).toBeCloseTo(0.95, 2);
  });

  it.each<[string, (t: TestEngine) => void]>([
    ['Close', (t) => t.engine.command(Command.Close, 0, t.now / 1000)],
    ['back', (t) => t.engine.back(BackPhase.Commit, 1, t.now / 1000)],
  ])('lands a %s on the thumbnail while a finger is paging', (_, close) => {
    const t = makeEngine();
    t.drag([300, 422], [140, 422], 300, { release: false });
    const shown = t.screenX();
    close(t);
    t.engine.setCloseTarget(THUMBNAIL);
    t.frame();
    expect(Math.abs(t.screenX() - shown)).toBeLessThan(1);
    t.up(1, [140, 422]);
    t.settle();
    expect(t.screenX()).toBeCloseTo(20, 0);
  });

  it('closes the page a settle was heading to, and says so first', () => {
    const t = makeEngine();
    t.engine.command(Command.Next, 0, 0);
    t.advance(60);
    t.engine.command(Command.Close, 0, t.now / 1000);
    t.engine.setCloseTarget(THUMBNAIL);
    t.settle();
    expect(t.events.map((e) => [e.type, e.index])).toEqual([
      [EventType.IndexChanged, 1],
      [EventType.CloseRequested, 1],
      [EventType.Closed, 1],
    ]);
    expect(t.screenX()).toBeCloseTo(20, 0);
  });

  it.each<[string, (t: TestEngine) => void]>([
    ['a page change', (t) => t.engine.command(Command.Next, 0, t.now / 1000)],
    ['a double tap zoom', (t) => t.doubleTap([195, 422])],
    [
      'a glide',
      (t) => {
        t.doubleTap([195, 422]);
        t.settle();
        t.drag([150, 422], [210, 422], 100);
      },
    ],
  ])(
    'sends nothing and asks for no frames after closing during %s',
    (_, start) => {
      const t = makeEngine();
      start(t);
      t.advance(20);
      t.engine.command(Command.Close, 0, t.now / 1000);
      while (t.eventsOf(EventType.Closed).length === 0) t.advance(8);
      expect(t.out().needsFrame).toBe(false);
      t.advance(1000);
      expect(t.events.at(-1)?.type).toBe(EventType.Closed);
      expect(t.out().pagerPosition).toBe(t.out().currentIndex);
    }
  );

  it('starts clean when it opens again after a close during a page drag', () => {
    const t = makeEngine({ index: 1 });
    t.drag([300, 422], [240, 422], 50);
    t.advance(60);
    t.drag([200, 422], [175, 422], 50, { release: false });
    t.engine.command(Command.Close, 0, t.now / 1000);
    t.up(1, [175, 422]);
    t.settle();
    t.engine.openFrom(THUMBNAIL, t.now / 1000);
    t.settle();
    t.doubleTap([195, 422]);
    t.settle();
    t.drag([200, 422], [170, 422], 200, { release: false });
    expect(t.out().pagerPosition).toBe(t.out().currentIndex);
  });

  it('sends no ZoomSettled for a zoom that a new open replaced', () => {
    const t = makeEngine();
    t.doubleTap([195, 422]);
    t.advance(60);
    t.down(1, [195, 422]);
    t.engine.openFrom(THUMBNAIL, t.now / 1000);
    t.settle();
    t.up(1, [195, 422]);
    t.tap([195, 422]);
    t.advance(400);
    expect(t.eventsOf(EventType.ZoomSettled)).toHaveLength(0);
  });

  it('starts a back close during the open flight from the shown pose', () => {
    const t = makeEngine();
    t.engine.openFrom(trigger, 0);
    t.advance(60);
    const shown = t.page();
    t.engine.back(BackPhase.Commit, 1, t.now / 1000);
    t.engine.setCloseTarget(trigger);
    t.frame();
    expect(Math.abs(t.page().scale - shown.scale)).toBeLessThan(0.05);
  });

  it('opens without a flight from an empty trigger', () => {
    const t = makeEngine();
    t.engine.openFrom(
      { ...trigger, drawn: { x: 0, y: 0, width: 0, height: 0 } },
      t.now / 1000
    );
    t.frame();
    expect(t.out().contentOpacity).toBeLessThan(0.2);
    expect(t.page().scale).toBeCloseTo(0.95, 2);
  });

  it('sends nothing when the items change after closing', () => {
    const t = makeEngine({ index: 2 });
    t.engine.command(Command.Close, 0, 0);
    t.settle();
    t.engine.setItems(2, 1);
    t.frame();
    expect(t.events.at(-1)?.type).toBe(EventType.Closed);
  });

  it.each<[string, [number, number], [number, number]]>([
    ['an unknown size', [0, 0], [4000, 3000]],
    ['a square thumbnail', [500, 500], [3000, 4000]],
  ])(
    'does not jump when the photo size arrives during the flight, after %s',
    (_, first, real) => {
      const largestStep = (sizeArrives: boolean) => {
        const t = makeEngine({ items: [sizeArrives ? first : real] });
        const drawn = () => {
          const { fit } = t.engine.fitInfo(0);
          const p = t.page();
          const box = [fit.width * p.scale, fit.height * p.scale] as const;
          const k = Math.min(box[0] / real[0], box[1] / real[1]);
          return [
            p.translateX + box[0] / 2,
            p.translateY + box[1] / 2,
            real[0] * k,
          ] as const;
        };
        t.engine.openFrom(THUMBNAIL, 0);
        t.advance(120);
        let last = drawn();
        let largest = 0;
        const look = () => {
          const next = drawn();
          largest = Math.max(
            largest,
            ...next.map((v, i) => Math.abs(v - last[i]!))
          );
          last = next;
        };
        if (sizeArrives) t.engine.setItemSize(0, real[0], real[1]);
        look();
        while (t.eventsOf(EventType.Opened).length === 0) {
          t.advance(1000 / 120);
          look();
        }
        t.advance(50);
        look();
        const { fit } = t.engine.fitInfo(0);
        expect(t.page().scale).toBe(1);
        expect(t.page().translateY).toBeCloseTo(fit.y, 2);
        expect(t.out().clipRect.height).toBeCloseTo(fit.height, 2);
        return largest;
      };
      expect(largestStep(true)).toBeLessThan(2 * largestStep(false));
    }
  );

  it('keeps the thumbnail landing when the photo size arrives while closing', () => {
    const t = makeEngine({ items: [[0, 0]] });
    t.engine.command(Command.Close, 0, 0);
    t.engine.setCloseTarget(THUMBNAIL);
    t.advance(100);
    t.engine.setItemSize(0, 4000, 3000);
    t.settle();
    const { fit } = t.engine.fitInfo(0);
    const p = t.page();
    expect(p.translateX + (fit.width * p.scale) / 2).toBeCloseTo(80, 0);
    expect(fit.width * p.scale).toBeCloseTo(120, 0);
  });

  it('lands on the target that comes last, also when the close is on its way', () => {
    const t = makeEngine({ items: [[1000, 1000]] });
    const square = { x: 200, y: 400, width: 96, height: 96 };
    const target = { drawn: square, clip: square, cornerRadius: 12 };
    t.engine.command(Command.Close, 0, 0);
    t.engine.setCloseTarget(target);
    t.advance(100);
    t.engine.setItemSize(0, 4000, 3000);
    const before = [t.page(), t.out()];
    const drawn = { x: 184, y: 400, width: 128, height: 96 };
    t.engine.setCloseTarget({ ...target, drawn });
    expect([t.page(), t.out()]).toEqual(before);
    t.settle();
    const { scale, translateX, translateY } = t.page();
    expect(scale).toBeCloseTo(128 / 390, 5);
    expect(translateX).toBeCloseTo(184, 3);
    expect(translateY).toBeCloseTo(400, 3);
    expect(t.eventsOf(EventType.Closed)).toHaveLength(1);
  });

  it('takes no target in an opening, also after a close that had one', () => {
    const opening = (target: TriggerRect | null) => {
      const t = makeEngine();
      t.engine.command(Command.Close, 0, 0);
      t.engine.setCloseTarget(THUMBNAIL);
      t.settle();
      t.engine.openFrom(THUMBNAIL, t.now / 1000);
      t.advance(50);
      t.engine.setCloseTarget(target);
      t.advance(100);
      return t.out();
    };
    const drawn = { ...THUMBNAIL.drawn, y: 500 };
    expect(opening({ ...THUMBNAIL, drawn })).toEqual(opening(null));
  });

  it('takes no target on the way when the close has none', () => {
    const t = makeEngine();
    t.engine.command(Command.Close, 0, 0);
    t.advance(100);
    t.engine.setCloseTarget(THUMBNAIL);
    t.settle();
    expect(t.page().scale).toBeCloseTo(0.95, 3);
  });

  it('keeps its target when one without an area comes on the way', () => {
    const t = makeEngine();
    t.engine.command(Command.Close, 0, 0);
    t.engine.setCloseTarget(THUMBNAIL);
    t.advance(100);
    t.engine.setCloseTarget(null);
    t.engine.setCloseTarget({
      ...THUMBNAIL,
      drawn: { ...THUMBNAIL.drawn, width: 0 },
    });
    t.settle();
    expect(t.page().translateX).toBeCloseTo(20, 3);
    expect(t.page().scale).toBeCloseTo(120 / 390, 5);
  });

  it('keeps a fading photo in the middle when its size arrives while closing', () => {
    const t = makeEngine({ items: [[0, 0]] });
    t.engine.command(Command.Close, 0, 0);
    t.advance(100);
    t.engine.setItemSize(0, 4000, 3000);
    t.settle();
    const { fit } = t.engine.fitInfo(0);
    const p = t.page();
    expect(p.scale).toBeCloseTo(0.95, 3);
    expect(p.translateX + (fit.width * p.scale) / 2).toBeCloseTo(195, 1);
    expect(p.translateY + (fit.height * p.scale) / 2).toBeCloseTo(422, 1);
  });

  it('keeps the shrink of a cancelled back gesture when the next one starts', () => {
    const t = makeEngine();
    const back = (phase: BackPhase, progress = 0) =>
      t.engine.back(phase, progress, t.now / 1000);
    back(BackPhase.Start);
    back(BackPhase.Progress, 0.8);
    back(BackPhase.Cancel);
    t.advance(30);
    const before = t.page().scale;
    expect(before).toBeLessThan(0.95);
    back(BackPhase.Start);
    expect(t.page().scale).toBeCloseTo(before, 5);
    back(BackPhase.Progress, 0.05);
    expect(t.page().scale).toBeCloseTo(before, 5);
    t.advance(600);
    expect(t.page().scale).toBeCloseTo(0.995, 4);
    back(BackPhase.Cancel);
    t.settle();
    expect(t.page().scale).toBe(1);
  });

  it('springs back from a back gesture that the next one replaced', () => {
    const t = makeEngine();
    t.engine.back(BackPhase.Start, 0, 0);
    t.engine.back(BackPhase.Progress, 0.8, 0);
    const before = t.page().scale;
    t.engine.back(BackPhase.Start, 0, 0);
    expect(t.page().scale).toBeCloseTo(before, 5);
    t.settle();
    expect(t.page().scale).toBe(1);
  });

  it('keeps the shrink of a back gesture on a photo that a swipe leaves', () => {
    const t = makeEngine();
    t.engine.back(BackPhase.Start, 0, 0);
    t.engine.back(BackPhase.Progress, 0.5, 0);
    t.drag([300, 422], [100, 422], 150, { release: false });
    const before = t.page(0);
    expect(before.scale).toBeCloseTo(0.95, 3);
    t.up(1, [100, 422]);
    expect(t.out().currentIndex).toBe(1);
    expect(t.page(0)).toEqual(before);
    expect(t.page(1).scale).toBeCloseTo(0.95, 3);
  });

  it('does not animate a size that arrives during a Reduce Motion fade', () => {
    const t = makeEngine();
    t.engine.setReduceMotion(true);
    t.engine.openFrom(THUMBNAIL, 0);
    t.advance(100);
    const { contentOpacity } = t.out();
    t.engine.setItemSize(0, 3000, 4000);
    expect(t.page().scale).toBe(1);
    expect(t.page().translateY).toBeCloseTo(162, 3);
    expect(t.out().contentOpacity).toBeCloseTo(contentOpacity, 5);
    t.advance(50);
    expect(t.page().scale).toBe(1);
  });

  it('does not fly to the thumbnail when a size arrives while it fades out under Reduce Motion', () => {
    const t = makeEngine({ items: [[0, 0]] });
    t.engine.setReduceMotion(true);
    t.engine.command(Command.Close, 0, 0);
    t.engine.setCloseTarget(THUMBNAIL);
    t.advance(100);
    t.engine.setItemSize(0, 4000, 3000);
    t.settle();
    expect(t.page()).toMatchObject({ scale: 1, translateY: 275.75 });
    expect(t.eventsOf(EventType.Closed)).toHaveLength(1);
  });

  it.each([400, 490, 530, 545])(
    'grows a photo smoothly when its size changes %i ms into the open flight',
    (ms) => {
      const t = makeEngine();
      t.engine.openFrom(THUMBNAIL, 0);
      t.advance(ms);
      expect(t.out().transitionPhase).toBe(TransitionPhase.Opening);
      const before = t.page().scale;
      t.engine.setItemSize(0, 3000, 4000);
      const scales = [t.page().scale];
      expect(scales[0]).toBeCloseTo(before * 0.5625, 2);
      while (t.frame()) {
        t.now += 1000 / 120;
        scales.push(t.page().scale);
      }
      const steps = scales.slice(1).map((s, i) => Math.abs(s - scales[i]!));
      expect(Math.max(...steps)).toBeLessThan(0.08);
      expect(t.page().scale).toBe(1);
    }
  );

  it('does not snap a photo that still grows into its size when a finger lands', () => {
    const t = makeEngine();
    t.engine.openFrom(THUMBNAIL, 0);
    t.advance(490);
    t.engine.setItemSize(0, 3000, 4000);
    t.advance(50);
    const before = t.page().scale;
    expect(before).toBeLessThan(0.9);
    t.down(1, [195, 422]);
    expect(t.page().scale).toBeCloseTo(before, 3);
    t.up(1, [195, 422]);
    t.settle();
    expect(t.page().scale).toBe(1);
  });

  it('opens on time when a late size changes nothing on screen', () => {
    const t = makeEngine({ items: [[0, 0]] });
    t.engine.openFrom(THUMBNAIL, 0);
    t.advance(490);
    t.engine.setItemSize(0, 390, 844);
    t.advance(100);
    expect(t.eventsOf(EventType.Opened)).toHaveLength(1);
  });

  it('opens on time when a late size moves the photo by a point', () => {
    const t = makeEngine();
    t.engine.openWithoutTrigger(0);
    t.advance(500);
    t.engine.setItemSize(0, 4000, 3020);
    t.advance(120);
    expect(t.eventsOf(EventType.Opened)).toHaveLength(1);
  });

  it('closes on time when a size arrives as the close ends', () => {
    const t = makeEngine();
    t.engine.command(Command.Close, 0, 0);
    t.engine.setCloseTarget(THUMBNAIL);
    t.advance(540);
    expect(t.eventsOf(EventType.Closed)).toHaveLength(0);
    t.engine.setItemSize(0, 3000, 4000);
    t.advance(60);
    expect(t.eventsOf(EventType.Closed)).toHaveLength(1);
  });

  it('shows a back gesture that starts during the open flight without a jump', () => {
    const t = makeEngine();
    t.engine.openFrom(THUMBNAIL, 0);
    t.advance(300);
    t.engine.back(BackPhase.Start, 0, t.now / 1000);
    let last = { scale: t.page().scale, backdrop: t.out().backdropOpacity };
    let scaleStep = 0;
    let backdropStep = 0;
    for (let i = 1; i <= 60; i++) {
      t.engine.back(BackPhase.Progress, Math.min(0.8, i / 20), t.now / 1000);
      t.advance(1000 / 120);
      const next = { scale: t.page().scale, backdrop: t.out().backdropOpacity };
      scaleStep = Math.max(scaleStep, Math.abs(next.scale - last.scale));
      backdropStep = Math.max(
        backdropStep,
        Math.abs(next.backdrop - last.backdrop)
      );
      last = next;
    }
    expect(t.eventsOf(EventType.Opened)).toHaveLength(1);
    expect(t.page().scale).toBeCloseTo(0.92, 3);
    expect(scaleStep).toBeLessThan(0.02);
    expect(backdropStep).toBeLessThan(0.05);
  });
});
