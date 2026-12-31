import { makeEngine, THUMBNAIL, type TestEngine } from './harness';
import { Command, EventType, CloseReason, TransitionPhase } from '../types';

describe('commands and wheel', () => {
  const now = (t: TestEngine) => t.now / 1000;

  /** The type of every event so far. */
  const typesOf = (t: TestEngine) => {
    t.drain();
    return t.events.map(({ type }) => type);
  };

  it('pages by command and jumps without animation', () => {
    const t = makeEngine();
    t.engine.command(Command.Next, 0, now(t));
    t.settle();
    expect(t.out().currentIndex).toBe(1);
    t.engine.command(Command.JumpTo, 4, now(t));
    t.frame();
    expect(t.out().pagerPosition).toBe(4);
    t.engine.command(Command.Next, 0, now(t));
    t.settle();
    expect(t.out().currentIndex).toBe(4);
  });

  it('speeds up when Next comes again during a page turn', () => {
    const t = makeEngine();
    const step = () => {
      const before = t.out().pagerPosition;
      t.advance(8);
      return t.out().pagerPosition - before;
    };
    t.engine.command(Command.Next, 0, now(t));
    t.advance(42);
    const speed = step();
    t.engine.command(Command.Next, 0, now(t));
    expect(step()).toBeGreaterThan(speed);
    t.settle();
    expect(t.out().currentIndex).toBe(2);
  });

  it('zooms in steps and resets', () => {
    const t = makeEngine();
    t.engine.command(Command.ZoomIn, 0, now(t));
    t.settle();
    expect(t.page().scale).toBeCloseTo(1.5, 3);
    t.engine.command(Command.ResetZoom, 0, now(t));
    t.settle();
    expect(t.page().scale).toBe(1);
  });

  it('zooms out by the same step, but not below fit', () => {
    const t = makeEngine();
    const zoom = (command: Command) => {
      t.engine.command(command, 0, now(t));
      t.settle();
      return t.page().scale;
    };
    zoom(Command.ZoomIn);
    expect(zoom(Command.ZoomIn)).toBeCloseTo(2.25, 3);
    expect(zoom(Command.ZoomOut)).toBeCloseTo(1.5, 3);
    expect(zoom(Command.ZoomOut)).toBe(1);
    expect(zoom(Command.ZoomOut)).toBe(1);
  });

  it('closes by command', () => {
    const t = makeEngine();
    t.engine.command(Command.Close, 0, now(t));
    t.settle();
    expect(t.eventsOf(EventType.CloseRequested)[0]?.reason).toBe(
      CloseReason.Command
    );
    expect(t.eventsOf(EventType.Closed)).toHaveLength(1);
  });

  it('ends two closes at once in one Closed, and a later one in another', () => {
    const t = makeEngine();
    const close = () => t.engine.command(Command.Close, 0, now(t));
    close();
    close();
    t.settle();
    expect(typesOf(t)).toEqual([EventType.CloseRequested, EventType.Closed]);
    t.now += 1000;
    close();
    expect(typesOf(t).slice(2)).toEqual([EventType.Closed]);
    expect(t.out().needsFrame).toBe(false);
  });

  describe('when nobody sees the viewer', () => {
    it.each<[string, (t: TestEngine) => void]>([
      ['at rest', () => {}],
      ['without photos', ({ engine }) => engine.setItems(0, 0)],
      ['while it opens', ({ engine }) => engine.openFrom(THUMBNAIL, 0)],
      ['in a page turn', ({ engine }) => engine.command(Command.Next, 0, 0)],
      [
        'after a swipe that throws the photo out',
        (t) => {
          t.drag([195, 300], [195, 540], 100);
          t.advance(20);
        },
      ],
      [
        'on the way to a thumbnail',
        (t) => {
          t.engine.command(Command.Close, 0, 0);
          t.engine.setCloseTarget(THUMBNAIL);
          t.advance(50);
        },
      ],
    ])('ends a close without another frame, %s', (_, start) => {
      const t = makeEngine();
      start(t);
      t.engine.command(Command.Close, 0, now(t));
      t.engine.finishClose();
      expect(typesOf(t).slice(-2)).toEqual([
        EventType.CloseRequested,
        EventType.Closed,
      ]);
      const { pagerPosition, currentIndex } = t.out();
      expect(pagerPosition).toBe(currentIndex);
      expect(t.out()).toMatchObject({
        needsFrame: false,
        transitionPhase: TransitionPhase.Closing,
        transitionProgress: 1,
      });
      t.engine.finishClose();
      t.advance(1000);
      expect(t.eventsOf(EventType.Closed)).toHaveLength(1);
    });

    it('says that it has not opened when it closes before that', () => {
      const t = makeEngine();
      expect(t.engine.isOpen()).toBe(false);
      t.engine.command(Command.Close, 0, 0);
      expect(t.engine.isOpen()).toBe(false);
      t.engine.finishClose();
      expect(t.engine.isOpen()).toBe(false);
    });

    it('changes nothing as long as nothing closes', () => {
      const t = makeEngine();
      t.engine.openWithoutTrigger(0);
      t.advance(50);
      const before = t.out();
      t.engine.finishClose();
      expect(t.out()).toEqual(before);
      t.settle();
      expect(typesOf(t)).toEqual([EventType.Opened]);
    });

    it('opens again after that', () => {
      const t = makeEngine();
      t.engine.command(Command.Close, 0, 0);
      t.engine.finishClose();
      t.engine.openWithoutTrigger(now(t));
      t.settle();
      expect(typesOf(t).at(-1)).toBe(EventType.Opened);
      expect(t.out()).toMatchObject({ backdropOpacity: 1, contentOpacity: 1 });
    });
  });

  it('is open from the start of the opening to the end of the close', () => {
    const t = makeEngine();
    t.engine.openFrom(THUMBNAIL, 0);
    expect(t.engine.isOpen()).toBe(true);
    t.settle();
    t.engine.command(Command.Close, 0, now(t));
    t.advance(50);
    expect(t.engine.isOpen()).toBe(true);
    t.settle();
    expect(t.engine.isOpen()).toBe(false);
  });

  it.each<[string, (t: TestEngine) => void]>([
    ['for the first time', () => {}],
    [
      'after a close',
      (t) => {
        t.doubleTap([195, 422]);
        t.engine.command(Command.Close, 0, now(t));
        t.settle();
      },
    ],
    [
      'over an opening that runs',
      (t) => {
        t.engine.openFrom(THUMBNAIL, now(t));
        t.advance(50);
      },
    ],
    [
      'in the middle of a page turn',
      (t) => {
        t.engine.command(Command.Next, 0, now(t));
        t.advance(50);
      },
    ],
  ])('opens at once and rests, %s', (_, start) => {
    const t = makeEngine();
    start(t);
    t.drain();
    t.events.length = 0;
    t.engine.openAtOnce();
    const { currentIndex, pagerPosition } = t.out();
    expect(typesOf(t)).toEqual([EventType.Opened]);
    expect(pagerPosition).toBe(currentIndex);
    expect(t.page().scale).toBe(1);
    expect(t.out()).toMatchObject({
      needsFrame: false,
      backdropOpacity: 1,
      chromeVisibility: 1,
      contentOpacity: 1,
      transitionPhase: TransitionPhase.None,
    });
    t.engine.command(Command.ZoomIn, 0, now(t));
    t.settle();
    expect(t.page().scale).toBeCloseTo(1.5, 3);
  });

  it.each<[string, (t: TestEngine) => void]>([
    ['at once', ({ engine }) => engine.openAtOnce()],
    ['from a thumbnail', (t) => t.engine.openFrom(THUMBNAIL, now(t))],
  ])('ends a close that an opening %s cuts off', (_, open) => {
    const t = makeEngine();
    t.engine.openAtOnce();
    t.engine.command(Command.Close, 0, now(t));
    t.advance(50);
    open(t);
    t.settle();
    expect(typesOf(t).slice(1)).toEqual([
      EventType.CloseRequested,
      EventType.Closed,
      EventType.Opened,
    ]);
    expect(t.engine.isOpen()).toBe(true);
  });

  it('zooms and pans with a wheel', () => {
    const t = makeEngine();
    t.engine.wheel(0, -100, 195, 422, true, now(t));
    t.frame();
    expect(t.page().scale).toBeCloseTo(Math.E, 2);
    const x = t.page().translateX;
    t.engine.wheel(30, 0, 195, 422, false, now(t));
    t.frame();
    expect(t.page().translateX).toBeCloseTo(x - 30, 1);
  });

  it('closes on a Close command with a finger down or during the open flight', () => {
    const trigger = {
      drawn: { x: 20, y: 100, width: 120, height: 90 },
      clip: { x: 20, y: 100, width: 90, height: 90 },
      cornerRadius: 12,
    };
    const a = makeEngine();
    a.down(1, [195, 422]);
    a.engine.command(Command.Close, 0, now(a));
    a.up(1, [195, 422]);
    a.settle();
    expect(a.eventsOf(EventType.CloseRequested)).toHaveLength(1);
    const b = makeEngine();
    b.engine.openFrom(trigger, 0);
    b.advance(80);
    b.engine.command(Command.Close, 0, now(b));
    b.settle();
    expect(b.eventsOf(EventType.Closed)).toHaveLength(1);
  });

  it('goes to index 70000', () => {
    const t = makeEngine({
      items: Array.from(
        { length: 80000 },
        () => [4000, 3000] as [number, number]
      ),
    });
    t.engine.command(Command.GoTo, 70000, 0);
    t.settle();
    expect(t.out().currentIndex).toBe(70000);
  });

  it.each([
    ['scrolls', false],
    ['pinches', true],
  ])(
    'lets a page finish springing back to fit when a trackpad %s',
    (_, pinch) => {
      const t = makeEngine();
      t.pinch([195, 422], 200, 170, 400);
      t.advance(16);
      const before = t.page().scale;
      expect(before).toBeLessThan(0.99);
      t.engine.wheel(0, 30, 195, 422, pinch, now(t));
      expect(t.page().scale).toBeCloseTo(before, 5);
      t.settle();
      expect(t.page().scale).toBe(1);
    }
  );

  it('does not jump when the wheel turns while a photo springs back to its edge', () => {
    const t = makeEngine();
    t.pinch([195, 422], 100, 200, 300);
    t.settle();
    t.drag([100, 422], [400, 422], 300, { holdMs: 100 });
    t.advance(16);
    const before = t.page().translateX;
    expect(before).toBeGreaterThan(20);
    t.engine.wheel(10, 0, 195, 422, false, now(t));
    expect(t.page().translateX).toBeCloseTo(before, 3);
    t.settle();
    expect(t.page().translateX).toBeCloseTo(0, 1);
  });

  it('follows a trackpad pinch during a zoom animation', () => {
    const t = makeEngine();
    t.engine.command(Command.ZoomIn, 0, now(t));
    t.advance(50);
    const before = t.page().scale;
    t.engine.wheel(0, -20, 195, 422, true, now(t));
    expect(t.page().scale).toBeCloseTo(before * Math.exp(0.2), 3);
  });

  it('finishes zooming out while a trackpad still scrolls', () => {
    const t = makeEngine();
    t.doubleTap([195, 422]);
    t.settle();
    t.doubleTap([195, 422]);
    for (let i = 0; i < 12; i++) {
      t.engine.wheel(0, 8, 195, 422, false, now(t));
      t.advance(16);
    }
    t.settle();
    expect(t.page().scale).toBe(1);
  });

  it('answers a command as soon as the photo looks open', () => {
    const t = makeEngine();
    t.engine.openFrom(THUMBNAIL, 0);
    t.advance(300);
    expect(t.eventsOf(EventType.Opened)).toHaveLength(0);
    t.engine.command(Command.Next, 0, now(t));
    expect(t.eventsOf(EventType.Opened)).toHaveLength(1);
    t.settle();
    expect(t.out().currentIndex).toBe(1);
  });

  it('finishes shrinking the photo it leaves when it closes during a page turn', () => {
    const t = makeEngine();
    t.doubleTap([195, 422]);
    t.settle();
    t.engine.command(Command.Next, 0, now(t));
    t.advance(50);
    t.engine.command(Command.Close, 0, now(t));
    t.engine.setCloseTarget(THUMBNAIL);
    t.advance(350);
    expect(t.page(0).scale).toBeLessThan(1.05);
  });

  it('sends no ZoomSettled after CloseRequested', () => {
    const t = makeEngine();
    t.doubleTap([195, 422]);
    t.settle();
    t.engine.command(Command.ResetZoom, 0, now(t));
    t.advance(120);
    t.engine.command(Command.Next, 0, now(t));
    t.advance(30);
    t.engine.command(Command.Close, 0, now(t));
    t.engine.setCloseTarget(THUMBNAIL);
    t.settle();
    const order = t.events.map((event) => event.type);
    expect(order.slice(order.indexOf(EventType.CloseRequested))).toEqual([
      EventType.CloseRequested,
      EventType.Closed,
    ]);
  });

  it('scrolls with the wheel as soon as a zoom looks finished', () => {
    const t = makeEngine();
    t.doubleTap([195, 422]);
    t.advance(380);
    expect(t.eventsOf(EventType.ZoomSettled)).toHaveLength(0);
    const before = t.page().translateX;
    t.engine.wheel(30, 0, 195, 422, false, now(t));
    expect(Math.abs(t.page().translateX - (before - 30))).toBeLessThan(4);
    expect(t.eventsOf(EventType.ZoomSettled)).toHaveLength(1);
  });

  it('ends a cancelled close drag when the next page arrives', () => {
    const t = makeEngine();
    t.drag([195, 322], [195, 522], 400, { holdMs: 100 });
    t.engine.command(Command.Next, 0, now(t));
    t.advanceUntil(() => t.out().pagerPosition === 1);
    expect(t.out().dismissProgress).toBe(0);
    expect(t.page(1).scale).toBe(1);
  });

  it('leaves a photo where a close drag left it when a command turns the page', () => {
    const t = makeEngine();
    t.drag([195, 422], [195, 522], 400, { holdMs: 100 });
    const before = t.page(0);
    t.engine.command(Command.Next, 0, now(t));
    expect(t.page(0)).toEqual(before);
    expect(t.page(1).scale).toBe(1);
    t.settle();
    expect(t.out().currentIndex).toBe(1);
    expect(t.page(1).scale).toBe(1);
  });

  it('does not close when a finger drags down between two pages', () => {
    const t = makeEngine();
    t.drag([195, 422], [195, 522], 400, { holdMs: 100 });
    t.engine.command(Command.Next, 0, now(t));
    t.advance(50);
    t.drag([195, 300], [195, 620], 200);
    t.settle();
    expect(t.eventsOf(EventType.CloseRequested)).toHaveLength(0);
    expect(t.out().pagerPosition).toBe(t.out().currentIndex);
  });

  it('shrinks a zoomed photo back to fit while a command slides it out', () => {
    const t = makeEngine();
    t.doubleTap([195, 422]);
    t.settle();
    expect(t.page(0).scale).toBeGreaterThan(2);
    t.engine.command(Command.Next, 0, now(t));
    t.advanceUntil(() => t.out().pagerPosition >= 0.99);
    const { translateX, scale } = t.page(0);
    const right = translateX + 390 * scale - t.out().pagerPosition * 410;
    expect(right).toBeLessThan(5);
  });

  it('finishes that shrink while a finger holds the strip', () => {
    const t = makeEngine();
    t.doubleTap([195, 422]);
    t.settle();
    t.engine.command(Command.Next, 0, now(t));
    t.advance(60);
    t.down(1, [195, 422]);
    t.advance(600);
    expect(t.out().pagerPosition).toBeGreaterThan(0.05);
    expect(t.out().pagerPosition).toBeLessThan(0.95);
    expect(t.page(0).scale).toBeCloseTo(1, 3);
  });

  it('says which page a jump landed on', () => {
    const t = makeEngine();
    t.engine.command(Command.JumpTo, 3, now(t));
    expect(t.eventsOf(EventType.IndexChanged)).toEqual([
      expect.objectContaining({ index: 3 }),
    ]);
  });

  it('takes a moving strip up from where it is at the time of the command', () => {
    const turning = () => {
      const t = makeEngine();
      t.engine.command(Command.Next, 0, 0);
      t.advance(60);
      t.now += 16;
      return t;
    };
    const alone = turning();
    alone.frame();
    const again = turning();
    again.engine.command(Command.Next, 0, again.now / 1000);
    const { pagerPosition } = again.out();
    expect(pagerPosition).toBeCloseTo(alone.out().pagerPosition, 5);
  });
});
