import {
  freeEngines,
  makeEngine,
  random,
  THUMBNAIL,
  type Point,
  type TestEngine,
} from './harness';
import {
  BackPhase,
  Claim,
  Command,
  EventType,
  TransitionPhase,
  type EngineOutput,
} from '../types';

// Jest looks globals up slowly, and this file reads them millions of times.
const { abs, floor, hypot, max, min } = Math;

interface Edges {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Where the strip is, counted in the pages it lists. They stand side by side, also when a slide leaves out the photos between two of them. */
function placeOf({ pages, mountedCount, pagerPosition }: EngineOutput): number {
  const indexes = pages.slice(0, mountedCount).map((page) => page.index);
  const next = indexes.findIndex((index) => index > pagerPosition);
  const last = next < 0 ? mountedCount - 1 : max(0, next - 1);
  const apart = next > 0 ? indexes[next]! - indexes[last]! : 1;
  return last + (pagerPosition - indexes[last]!) / apart;
}

function photosOnScreen(t: TestEngine, rtl: boolean): Map<number, Edges> {
  const out = t.out();
  const photos = new Map<number, Edges>();
  const place = placeOf(out);
  for (const [i, p] of out.pages.slice(0, out.mountedCount).entries()) {
    const { fit } = t.engine.fitInfo(p.index);
    const strip = (i - place) * (t.width + 20);
    const left = p.translateX + (rtl ? -strip : strip);
    const right = left + fit.width * p.scale;
    const bottom = p.translateY + fit.height * p.scale;
    const inside = left < t.width && right > 0;
    if (inside && p.translateY < t.height && bottom > 0) {
      photos.set(p.index, { left, top: p.translateY, right, bottom });
    }
  }
  return photos;
}

/** What fades while the viewer closes, and how far the closing is. */
function fades(t: TestEngine) {
  const { backdropOpacity, chromeVisibility, dismissProgress } = t.out();
  return {
    backdrop: backdropOpacity,
    chrome: chromeVisibility,
    progress: dismissProgress,
  };
}

/** Runs one random sequence and returns everything that moved or faded on its own. */
function play(seed: number, rtl: boolean): string[] {
  const r = random(seed);
  const jumps: string[] = [];
  // In a long list a jump leaves out up to 30 photos, and in a short one it ends beside the first or the last.
  let count = seed % 2 === 0 ? 33 : 5;
  const items = Array(count).fill([4000, 3000]);
  const t = makeEngine({ index: 2, rtl, items });
  for (const i of [1, 3]) t.engine.setItemSize(i, 3000, 4000);
  const fingers = new Map<number, Point>();

  // Runs an input on a fresh frame, so whatever moves was moved by the input.
  const input = (name: string, allowed: number, run: () => number | void) => {
    t.frame();
    const opening = t.out().transitionPhase === TransitionPhase.Opening;
    const before = photosOnScreen(t, rtl);
    const shown = fades(t);
    const claimed = t.out().claim === Claim.Claimed;
    const renumbered = run() ?? 0;
    const after = photosOnScreen(t, rtl);
    const landed =
      opening && t.out().transitionPhase !== TransitionPhase.Opening;
    if (landed) return;
    const starts = !claimed && t.out().claim === Claim.Claimed;
    if (name !== 'move' || starts) {
      const now = fades(t);
      // The chrome is gone after 50 points of a close drag.
      const limit = starts ? 0.001 : allowed / 50;
      for (const fade of ['backdrop', 'chrome', 'progress'] as const) {
        const by = abs(now[fade] - shown[fade]);
        // A finger that lands ends the last points of a way back, which is little of the backdrop.
        const most = fade === 'backdrop' && name === 'down' ? 0.06 : limit;
        if (by > most) {
          jumps.push(`seed ${seed}: the ${fade} jumped by ${by} on ${name}`);
        }
      }
    }
    for (const [index, a] of before) {
      const b = after.get(index + renumbered);
      // Fingers may zoom or shrink a photo, and then its edges move further than they do.
      const resized = b && abs(b.right - b.left - (a.right - a.left)) > 0.01;
      if (!b || (name === 'move' && resized)) continue;
      const moved = max(
        abs(a.left - b.left),
        abs(a.top - b.top),
        abs(a.right - b.right),
        abs(a.bottom - b.bottom)
      );
      if (moved > allowed) {
        jumps.push(`seed ${seed}: photo ${index} moved ${moved} on ${name}`);
      }
    }
  };
  // A finger that lands and rests holds what it caught, unless that is on its way back to fit.
  const hold = (ms: number) => {
    const before = photosOnScreen(t, rtl);
    t.advance(ms);
    const after = photosOnScreen(t, rtl);
    if (t.out().transitionPhase !== TransitionPhase.None) return;
    for (const [index, a] of before) {
      const b = after.get(index);
      if (!b || abs(b.right - b.left - (a.right - a.left)) > 0.01) continue;
      const moved = max(abs(a.left - b.left), abs(a.top - b.top));
      if (moved > 0.5) {
        jumps.push(
          `seed ${seed}: photo ${index} moved ${moved} under a finger`
        );
      }
    }
  };
  const at = () => t.now / 1000;
  const steps: Array<[number, () => void]> = [
    [8, () => t.advance(r() * 250)],
    [
      9,
      () => {
        const p: Point = [r() * t.width, r() * t.height];
        const [other] = fingers.values();
        if (other && hypot(p[0] - other[0], p[1] - other[1]) < 60) return;
        const id = fingers.has(1) ? 2 : 1;
        if (fingers.has(id)) return;
        fingers.set(id, p);
        // A touch lands an animation that has less than 4 points left.
        input('down', 9, () => t.down(id, p));
        if (fingers.size === 1 && r() < 0.3) hold(r() * 300);
      },
    ],
    [
      24,
      () => {
        if (fingers.size === 0) return;
        let went = 0;
        for (const [id, [x, y]] of fingers) {
          const to: Point = [
            min(t.width, max(0, x + (r() - 0.5) * 60)),
            min(t.height, max(0, y + (r() - 0.5) * 60)),
          ];
          went = max(went, hypot(to[0] - x, to[1] - y));
          fingers.set(id, to);
        }
        t.now += 2 + r() * 14;
        input('move', went + 1, () => t.move([...fingers.entries()]));
      },
    ],
    [
      8,
      () => {
        const [first] = [...fingers.keys()].slice(floor(r() * fingers.size));
        if (first === undefined) return;
        const p = fingers.get(first)!;
        fingers.delete(first);
        t.now += r() * 6;
        input('up', 0.5, () => t.up(first, p));
      },
    ],
    [
      5,
      () => {
        const command = [
          Command.Next,
          Command.Previous,
          Command.GoTo,
          Command.ZoomIn,
          Command.ZoomOut,
          Command.ResetZoom,
        ][floor(r() * 6)]!;
        const target = floor(r() * count);
        input(Command[command]!, 0.5, () =>
          t.engine.command(command, target, at())
        );
      },
    ],
    [
      3,
      () => {
        const phase = [BackPhase.Start, BackPhase.Progress, BackPhase.Cancel];
        const next = phase[floor(r() * 3)]!;
        const allowed = next === BackPhase.Progress ? Infinity : 0.5;
        input(BackPhase[next]!, allowed, () => t.engine.back(next, r(), at()));
      },
    ],
    [
      3,
      () => {
        const [dx, dy] = [(r() - 0.5) * 100, (r() - 0.5) * 100];
        const pinch = r() < 0.5;
        const allowed = pinch ? Infinity : max(abs(dx), abs(dy)) + 5;
        input('wheel', allowed, () =>
          t.engine.wheel(dx, dy, r() * t.width, r() * t.height, pinch, at())
        );
      },
    ],
    [
      3,
      () => {
        // The strip has to stop at a side that lost its page, which can take a few points off.
        input('new list', 15, () => {
          const was = t.out().currentIndex;
          const added = floor(r() * 3);
          count += added + floor(r() * 3);
          t.engine.setItems(count, was + added);
          return added;
        });
      },
    ],
  ];
  const total = steps.reduce((sum, [weight]) => sum + weight, 0);
  if (r() < 0.2) t.engine.openFrom(THUMBNAIL, 0);
  for (let i = 0; i < 40; i++) {
    let pick = r() * total;
    steps.find(([weight]) => (pick -= weight) < 0)![1]();
    if (t.events.some((event) => event.type === EventType.Closed)) return jumps;
  }

  for (const [id, p] of fingers) t.up(id, p);
  t.engine.back(BackPhase.Cancel, 0, at());
  t.settle(5000);
  const out = t.out();
  if (out.transitionPhase === TransitionPhase.Closing) return jumps;
  const rests = out.pagerPosition === out.currentIndex;
  const { maxScale } = t.engine.fitInfo(out.currentIndex);
  const { scale } = t.page();
  if (!rests || scale < 1 || scale > maxScale + 0.01) {
    jumps.push(`seed ${seed}: rests at ${out.pagerPosition}, scale ${scale}`);
  }
  t.engine.command(Command.ResetZoom, 0, at());
  t.settle();
  t.pinch([t.width / 2, t.height / 2], 100, 160, 200);
  t.settle();
  if (abs(t.page().scale - 1.6) > 0.05) {
    jumps.push(`seed ${seed}: a pinch to 1.6 gives ${t.page().scale}`);
  }
  return jumps;
}

describe('random gesture sequences', () => {
  it.each([
    ['left to right', false],
    ['right to left', true],
  ])('never move or fade a photo on their own, %s', (_, rtl) => {
    const jumps: string[] = [];
    for (let seed = 1; seed <= 400; seed++) {
      jumps.push(...play(seed, rtl));
      freeEngines();
    }
    expect(jumps).toEqual([]);
  });
});
