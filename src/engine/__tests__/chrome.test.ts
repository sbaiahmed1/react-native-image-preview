import { makeEngine, type Point, type TestEngine } from './harness';
import { Claim, Command, EventType } from '../types';

describe('chrome', () => {
  it('toggles on a single tap', () => {
    const t = makeEngine();
    t.tap([195, 422]);
    t.advance(300);
    t.settle();
    expect(t.out().chromeVisibility).toBe(0);
    t.tap([195, 422]);
    t.advance(300);
    t.settle();
    expect(t.out().chromeVisibility).toBe(1);
  });

  it('leaves the chrome alone on a tap when the option is off', () => {
    const t = makeEngine({ config: { tapTogglesChrome: 0 } });
    t.tap([195, 422]);
    t.advance(600);
    expect(t.out().chromeVisibility).toBe(1);
    expect(t.eventsOf(EventType.SingleTap)).toHaveLength(1);
  });

  it('brings the chrome back when the option goes off after a tap hid it', () => {
    const t = makeEngine();
    t.tap([195, 422]);
    t.advance(600);
    expect(t.out().chromeVisibility).toBe(0);
    // No frame runs while nothing moves.
    t.now += 5000;
    t.engine.setConfig({ tapTogglesChrome: 0 });
    expect(t.out().needsFrame).toBe(true);
    t.frame();
    expect(t.out().chromeVisibility).toBe(0);
    t.advance(100);
    expect(t.out().chromeVisibility).toBeCloseTo(0.5, 1);
    t.advance(110);
    expect(t.out().chromeVisibility).toBe(1);
    t.engine.setConfig({ tapTogglesChrome: 1 });
    t.advance(300);
    expect(t.out().chromeVisibility).toBe(1);
    t.tap([195, 422]);
    t.advance(600);
    expect(t.out().chromeVisibility).toBe(0);
  });

  it.each<[string, boolean, number]>([
    ['before the zoom', true, 0],
    ['while zoomed, after another tap showed it', false, 2],
  ])(
    'waits for fit with the chrome when the option goes off and a tap hid it %s',
    (_, before, during) => {
      const t = makeEngine();
      const tap = () => {
        t.tap([195, 422]);
        t.advance(600);
      };
      if (before) tap();
      t.pinch([195, 422], 100, 150, 300);
      t.settle();
      for (let i = 0; i < during; i++) tap();
      expect(t.out().chromeVisibility).toBe(0);
      t.engine.setConfig({ tapTogglesChrome: 0 });
      t.advance(300);
      expect(t.out().chromeVisibility).toBe(0);
      t.engine.command(Command.ResetZoom, 0, t.now / 1000);
      t.settle();
      expect(t.out().chromeVisibility).toBe(1);
    }
  );

  it('leaves the chrome up on a zoomed photo when the option goes off after a tap showed it', () => {
    const t = makeEngine();
    t.pinch([195, 422], 100, 150, 300);
    t.settle();
    t.tap([195, 422]);
    t.advance(600);
    t.engine.setConfig({ tapTogglesChrome: 0 });
    t.advance(300);
    expect(t.page().scale).toBeGreaterThan(1.4);
    expect(t.out().chromeVisibility).toBe(1);
  });

  it('does not show the chrome again when the option goes off while the viewer closes', () => {
    const t = makeEngine();
    t.tap([195, 422]);
    t.advance(600);
    t.engine.command(Command.Close, 0, t.now / 1000);
    t.advance(20);
    t.engine.setConfig({ tapTogglesChrome: 0 });
    while (t.frame()) {
      expect(t.out().chromeVisibility).toBe(0);
      t.now += 8;
    }
    expect(t.eventsOf(EventType.Closed)).toHaveLength(1);
  });

  it('hides while zoomed and returns at fit', () => {
    const t = makeEngine();
    t.pinch([195, 422], 100, 150, 300);
    t.settle();
    expect(t.out().chromeVisibility).toBe(0);
    t.doubleTap([195, 422]);
    t.settle();
    expect(t.out().chromeVisibility).toBe(1);
  });

  it('stays hidden at fit when the user hid it', () => {
    const t = makeEngine();
    t.tap([195, 422]);
    t.advance(300);
    t.pinch([195, 422], 100, 150, 300);
    t.settle();
    t.doubleTap([195, 422]);
    t.settle();
    expect(t.out().chromeVisibility).toBe(0);
  });

  it('does not toggle the chrome when a tap stops a glide', () => {
    const t = makeEngine();
    t.pinch([195, 422], 100, 200, 300);
    t.settle();
    t.drag([150, 422], [210, 422], 100);
    t.advance(30);
    t.tap([195, 422]);
    t.advance(300);
    t.settle();
    expect(t.eventsOf(EventType.SingleTap)).toHaveLength(0);
    expect(t.out().chromeVisibility).toBe(0);
  });

  it.each<[string, (t: TestEngine) => void]>([
    [
      'a glide',
      (t) => {
        t.doubleTap([195, 422]);
        t.settle();
        t.drag([150, 422], [210, 422], 100);
        t.advance(2500);
      },
    ],
    [
      'a double tap zoom',
      (t) => {
        t.doubleTap([195, 422]);
        t.advance(400);
      },
    ],
    [
      'a cancelled close drag',
      (t) => {
        t.drag([195, 422], [195, 522], 400, { holdMs: 100 });
        t.advance(400);
      },
    ],
  ])('takes a tap once %s looks finished', (_, start) => {
    const t = makeEngine();
    start(t);
    expect(t.out().needsFrame).toBe(true);
    t.tap([195, 422]);
    t.advance(400);
    expect(t.eventsOf(EventType.SingleTap)).toHaveLength(1);
  });

  it.each<[string, (t: TestEngine) => void]>([
    ['a page stops being zoomable', (t) => t.engine.setItemZoomable(0, false)],
    ['the item is replaced', (t) => t.engine.setItems(5, 0, true)],
    [
      'a jump to another page',
      (t) => t.engine.command(Command.JumpTo, 2, t.now / 1000),
    ],
  ])('comes back on its own after %s resets the zoom', (_, reset) => {
    const t = makeEngine();
    t.doubleTap([195, 422]);
    t.settle();
    expect(t.out().chromeVisibility).toBe(0);
    reset(t);
    expect(t.out().needsFrame).toBe(true);
    t.settle();
    expect(t.out().chromeVisibility).toBe(1);
  });
});

describe('the chrome under two fingers', () => {
  const C: Point = [195, 422];

  const chrome = (t: TestEngine) => t.out().chromeVisibility;

  /** Takes the two fingers through distances, 8 ms and at most 2 points per move, and returns what the chrome showed. */
  const through = (t: TestEngine, distances: number[]): number[] => {
    const seen = [chrome(t)];
    distances.slice(1).forEach((to, i) => {
      const from = distances[i]!;
      const steps = Math.ceil(Math.abs(to - from) / 2);
      for (let k = 1; k <= steps; k++) {
        const d = from + ((to - from) * k) / steps;
        t.now += 8;
        t.move([
          [1, [195 - d / 2, 422]],
          [2, [195 + d / 2, 422]],
        ]);
        seen.push(chrome(t));
      }
    });
    return seen;
  };

  // The photo is at fit when the fingers are 200 points apart.
  it.each<[string, number[]]>([
    ['goes from below fit to zoomed', [170, 300]],
    ['wobbles around fit', [190, 210, 190, 210, 190, 210]],
    ['zooms in and goes back below fit', [230, 170]],
  ])('never comes back while a pinch %s', (_, distances) => {
    const t = makeEngine();
    t.pinch(C, 200, distances[0]!, 80, { release: false });
    const seen = through(t, distances);
    expect(seen[0]).toBeLessThan(1);
    seen.slice(1).forEach((v, i) => expect(v).toBeLessThanOrEqual(seen[i]!));
    expect(chrome(t)).toBe(0);
  });

  it('comes back when the fingers lift at fit, not before', () => {
    const t = makeEngine();
    t.pinch(C, 200, 170, 200, { release: false });
    through(t, [170, 200]);
    t.advance(300);
    expect(t.page().scale).toBeCloseTo(1, 5);
    expect(chrome(t)).toBe(0);
    t.release();
    t.advance(100);
    expect(chrome(t)).toBeCloseTo(0.5, 1);
    t.advance(110);
    expect(chrome(t)).toBe(1);
  });

  it('comes back in its own time while the photo springs back to fit', () => {
    const t = makeEngine();
    t.pinch(C, 200, 170, 300);
    expect(chrome(t)).toBe(0);
    t.advance(100);
    expect(t.page().scale).toBeLessThan(0.99);
    expect(chrome(t)).toBeCloseTo(0.5, 1);
    t.advance(110);
    expect(chrome(t)).toBe(1);
  });

  it('stays hidden when the fingers lift on a zoomed photo', () => {
    const t = makeEngine();
    t.pinch(C, 200, 170, 200, { release: false });
    through(t, [170, 300]);
    t.release();
    t.settle();
    expect(t.page().scale).toBeCloseTo(1.5, 1);
    expect(chrome(t)).toBe(0);
  });

  it('stays hidden after a pinch below fit when a tap hid it before', () => {
    const t = makeEngine();
    t.tap(C);
    t.advance(500);
    t.pinch(C, 200, 170, 200);
    t.settle();
    expect(chrome(t)).toBe(0);
    t.tap(C);
    t.advance(500);
    expect(chrome(t)).toBe(1);
  });

  const broughtBackWhileZoomed = () => {
    const t = makeEngine();
    t.pinch(C, 100, 200, 300);
    t.settle();
    t.tap(C);
    t.advance(500);
    expect(t.page().scale).toBeCloseTo(2, 1);
    expect(chrome(t)).toBe(1);
    return t;
  };

  it('stays up above fit when a tap brought it back while zoomed', () => {
    const t = broughtBackWhileZoomed();
    t.pinch(C, 300, 200, 300, { release: false });
    t.advance(300);
    expect(t.page().scale).toBeCloseTo(4 / 3, 2);
    expect(chrome(t)).toBe(1);
  });

  it('hides below fit whatever a tap decided, until a finger lifts', () => {
    const t = broughtBackWhileZoomed();
    t.pinch(C, 300, 135, 400, { release: false });
    t.advance(300);
    expect(t.page().scale).toBeLessThan(0.97);
    expect(chrome(t)).toBe(0);
    t.up(2, [262.5, 422]);
    t.advance(100);
    expect(chrome(t)).toBeCloseTo(0.5, 1);
    t.advance(110);
    expect(chrome(t)).toBe(1);
    t.release();
    t.settle();
    expect(t.eventsOf(EventType.CloseRequested)).toHaveLength(0);
    expect(chrome(t)).toBe(1);
  });

  it('is back on a photo that stays zoomed when a tap had brought it there', () => {
    const t = broughtBackWhileZoomed();
    t.pinch(C, 300, 135, 400, { release: false });
    through(t, [135, 240]);
    expect(chrome(t)).toBe(0);
    t.release();
    t.settle();
    expect(t.page().scale).toBeCloseTo(1.6, 1);
    expect(chrome(t)).toBe(1);
  });

  it('is gone when a slow pinch closes the viewer, also after a tap brought it back', () => {
    const t = broughtBackWhileZoomed();
    t.pinch(C, 300, 100, 1200);
    expect(t.eventsOf(EventType.CloseRequested)).toHaveLength(1);
    expect(t.out().backdropOpacity).toBeCloseTo(1 / 3, 2);
    expect(chrome(t)).toBe(0);
    while (t.frame()) {
      expect(chrome(t)).toBe(0);
      t.now += 8;
    }
    expect(t.eventsOf(EventType.Closed)).toHaveLength(1);
  });

  it('stays up while two fingers rest on a photo at fit over a moving strip', () => {
    const t = makeEngine({ index: 1 });
    t.drag([350, 422], [150, 422], 120);
    t.advance(50);
    t.down(1, [156, 400]);
    t.down(2, [266, 440]);
    t.move([
      [1, [168, 400]],
      [2, [278, 440]],
    ]);
    expect(t.out().claim).toBe(Claim.Claimed);
    t.advance(600);
    expect(chrome(t)).toBe(1);
  });
});
