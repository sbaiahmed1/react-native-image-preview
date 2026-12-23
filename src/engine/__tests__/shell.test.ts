import { makeCore, testModule, THUMBNAIL, type TestCore } from './harness';
import { ViewerCore } from '../ViewerCore';
import {
  BackPhase,
  Command,
  EventType,
  TransitionPhase,
  type MountedPage,
  type PageBox,
  type Rect,
  type TriggerRect,
} from '../types';

/** Where a photo of 4000x3000 fits on the screen of makeCore. */
const FIT: Rect = { x: 0, y: 275.75, width: 390, height: 292.5 };
const PAGE: Rect = { x: 0, y: 0, width: 390, height: 844 };
const NOWHERE: Rect = { x: 0, y: 0, width: 0, height: 0 };

/** A thumbnail that is cut on all four sides. */
const CROPPED: TriggerRect = {
  drawn: { x: 5, y: 100, width: 120, height: 90 },
  clip: { x: 20, y: 110, width: 90, height: 60 },
  cornerRadius: 12,
};

/** The page of the first photo, with the place React gave its content. */
const pageAt = (contentFrame: Rect): MountedPage => ({
  id: 100,
  index: 0,
  content: { width: 4000, height: 3000 },
  zoomable: true,
  contentFrame,
});

/** Where content shows on its page, for the rect React laid it out at. */
const shownAt = (box: PageBox, laidOut: Rect): Rect => ({
  x: box.x + (laidOut.x - box.bounds.x) * box.scaleX,
  y: box.y + (laidOut.y - box.bounds.y) * box.scaleY,
  width: laidOut.width * box.scaleX,
  height: laidOut.height * box.scaleY,
});

/** Where the engine shows a rect of the fitted photo on its page. */
const placeOf = ({ touches }: TestCore, index: number, rect: Rect): Rect => {
  const { scale, translateX, translateY } = touches.page(index);
  return {
    x: translateX + rect.x * scale,
    y: translateY + rect.y * scale,
    width: rect.width * scale,
    height: rect.height * scale,
  };
};

const middleOf = ({ x, y, width, height }: Rect) => ({
  x: x + width / 2,
  y: y + height / 2,
});

const expectRect = (actual: Rect, expected: Rect) => {
  for (const side of ['x', 'y', 'width', 'height'] as const) {
    expect(actual[side]).toBeCloseTo(expected[side], 2);
  }
};

/** Every number in a value, however deep. */
const numbersOf = (value: unknown): number[] => {
  if (typeof value === 'number') return [value];
  if (typeof value !== 'object' || value === null) return [];
  return Object.values(value).flatMap(numbersOf);
};

const secondsOf = (core: TestCore) => core.touches.now / 1000;

describe('shell frame', () => {
  it('puts the content where React laid it out when nothing moves', () => {
    const core = makeCore({ index: 1 });
    expect(core.box(1)).toMatchObject({
      bounds: FIT,
      x: 0,
      y: 275.75,
      scaleX: 1,
      scaleY: 1,
      clips: false,
    });
    expect([core.box(0).pageX, core.box(1).pageX, core.box(2).pageX]).toEqual([
      -410, 0, 410,
    ]);
  });

  it('puts the next page on the left in a right-to-left layout', () => {
    expect(makeCore({ index: 1, rtl: true }).box(2).pageX).toBe(-410);
  });

  it('scales content that React laid out for another screen size', () => {
    const core = makeCore();
    core.setViewport(844, 390);
    const box = core.box(0);
    expect(box).toMatchObject({ bounds: FIT, x: 162, y: 0 });
    expect(box.scaleX).toBeCloseTo(520 / 390, 4);
    expect(box.scaleY).toBeCloseTo(390 / 292.5, 4);
  });

  it('clips the current page to the thumbnail when the open flight starts', () => {
    const core = makeCore();
    core.engine.openFrom(
      {
        drawn: { x: 5, y: 100, width: 120, height: 90 },
        clip: { x: 20, y: 100, width: 90, height: 90 },
        cornerRadius: 12,
      },
      0
    );
    const box = core.box(0);
    expect(box.bounds.x).toBeCloseTo(48.75, 2);
    expect(box.bounds.y).toBeCloseTo(275.75, 2);
    expect(box.bounds.width).toBeCloseTo(292.5, 2);
    expect(box).toMatchObject({ x: 20, y: 100, clips: true });
    expect(box.cornerRadius).toBeCloseTo(39, 1);
  });

  it('rounds the corners the same for content laid out for another size', () => {
    const core = makeCore();
    core.setViewport(844, 390);
    core.engine.openFrom(THUMBNAIL, 0);
    const box = core.box(0);
    expect(box.cornerRadius * box.scaleX).toBeCloseTo(12, 3);
  });

  it('takes the layout of each page for its own content', () => {
    const core = makeCore({
      sizes: [
        [4000, 3000],
        [3000, 4000],
      ],
    });
    const tall = { x: 0, y: 162, width: 390, height: 520 };
    expect(core.box(0)).toMatchObject({ bounds: FIT, scaleX: 1, scaleY: 1 });
    expect(core.box(1)).toMatchObject({ bounds: tall, scaleX: 1, scaleY: 1 });
  });

  it('fills the page with content of unknown size', () => {
    const core = makeCore({ sizes: [[0, 0]] });
    expect(core.box(0)).toMatchObject({ bounds: PAGE, scaleX: 1 });
  });

  describe.each<[string, number, number]>([
    ['the screen React laid it out for', 390, 844],
    ['a screen that turned since', 844, 390],
  ])('on %s', (_, width, height) => {
    const middle: [number, number] = [width / 2, height / 2];
    const by = (x: number, y: number): [number, number] => [
      width / 2 + x,
      height / 2 + y,
    ];

    it.each<[string, (core: TestCore) => void]>([
      ['rests', () => {}],
      [
        'is zoomed and moved',
        (core) => {
          core.zoomTo(4);
          core.touches.drag(middle, by(60, 40), 200, { holdMs: 100 });
        },
      ],
      [
        'leaves in a swipe',
        ({ touches }) =>
          touches.drag(by(100, 0), by(-80, 0), 200, { release: false }),
      ],
      [
        'follows a close drag',
        ({ touches }) =>
          touches.drag(middle, by(20, 70), 200, { release: false }),
      ],
      [
        'shrinks with a back gesture',
        ({ engine }) => {
          engine.back(BackPhase.Start, 0, 0);
          engine.back(BackPhase.Progress, 0.6, 0);
        },
      ],
      [
        'flies out of its thumbnail',
        ({ engine, touches }) => {
          engine.openFrom(CROPPED, 0);
          touches.advance(100);
        },
      ],
      [
        'flies back into its thumbnail',
        ({ engine, touches }) => {
          engine.command(Command.Close, 0, 0);
          engine.setCloseTarget(CROPPED);
          touches.advance(100);
        },
      ],
    ])('shows a photo where the engine puts it when it %s', (__, move) => {
      const core = makeCore({ index: 1 });
      core.setViewport(width, height);
      move(core);
      const { pages, pageCount } = core.frame();
      expect(pageCount).toBe(3);
      for (const box of pages) {
        const { fit } = core.engine.fitInfo(box.index);
        const photo = { ...fit, x: 0, y: 0 };
        const visible = box.clips ? core.engine.output().clipRect : photo;
        expectRect(shownAt(box, FIT), placeOf(core, box.index, photo));
        expectRect(shownAt(box, box.bounds), placeOf(core, box.index, visible));
      }
    });

    it('covers just what shows of the thumbnail when a flight starts and when it lands', () => {
      const core = makeCore();
      core.setViewport(width, height);
      core.engine.openFrom(CROPPED, 0);
      const start = core.box(0);
      expectRect(shownAt(start, start.bounds), CROPPED.clip);
      core.touches.settle();
      core.engine.command(Command.Close, 0, secondsOf(core));
      core.engine.setCloseTarget(CROPPED);
      core.touches.settle();
      expect(core.eventsOf(EventType.Closed)).toHaveLength(1);
      const end = core.box(0);
      expectRect(shownAt(end, end.bounds), CROPPED.clip);
      expect(end.clips).toBe(true);
      expect(end.cornerRadius * end.scaleX).toBeCloseTo(12, 3);
    });
  });

  it('does not move a zoomed photo when React lays it out for the new screen', () => {
    const core = makeCore();
    core.setViewport(844, 390);
    core.zoomTo(2);
    const before = shownAt(core.box(0), FIT);
    core.sync(5, [
      [100, 0],
      [101, 1],
    ]);
    const box = core.box(0);
    expect(box.bounds).toEqual({ x: 162, y: 0, width: 520, height: 390 });
    expect(box.scaleX).toBeCloseTo(2, 2);
    expectRect(shownAt(box, box.bounds), before);
  });

  it('stays on the photo the user went to when React commits again', () => {
    const core = makeCore();
    core.engine.command(Command.GoTo, 2, 0);
    core.touches.settle();
    core.zoomTo(2);
    core.touches.events.length = 0;
    core.sync(5, [
      [101, 1],
      [102, 2],
      [103, 3],
    ]);
    expect(core.frame().currentIndex).toBe(2);
    expect(core.frame().scale).toBeCloseTo(2, 2);
    expect(core.eventsOf(EventType.IndexChanged)).toHaveLength(0);
  });

  it('gives the engine the size of every page and whether it zooms', () => {
    const core = makeCore({ mounted: [] });
    core.viewer.syncPages(5, 0, [
      { ...pageAt(FIT), zoomable: false },
      { ...pageAt(FIT), index: 1 },
    ]);
    const scaleAfterDoubleTap = () => {
      core.touches.doubleTap([195, 422]);
      core.touches.settle();
      return core.frame().scale;
    };
    expect(core.engine.fitInfo(0).fit).toEqual(FIT);
    expect(core.engine.fitInfo(1).fit).toEqual(FIT);
    expect(scaleAfterDoubleTap()).toBe(1);
    core.engine.command(Command.JumpTo, 1, secondsOf(core));
    expect(scaleAfterDoubleTap()).toBeGreaterThan(2);
  });

  it('leaves out a page whose index is no number', () => {
    const core = makeCore({ mounted: [] });
    core.viewer.syncPages(5, 0, [{ ...pageAt(FIT), index: Number.NaN }]);
    expect(core.engine.fitInfo(0).fit).toEqual(PAGE);
  });

  it('keeps a zoom running when the size of the screen stays the same', () => {
    const core = makeCore();
    core.touches.doubleTap([195, 422]);
    core.touches.advance(60);
    const before = core.frame();
    core.setViewport(390, 844);
    expect(core.frame()).toEqual(before);
    expect(before.needsFrame).toBe(true);
  });

  describe.each<[string, boolean, number]>([
    ['left to right', false, 1],
    ['right to left', true, -1],
  ])('in a layout from %s', (_, rtl, side) => {
    const placesOf = (core: TestCore) =>
      core.frame().pages.map((page) => page.pageX);

    it('moves the pages with the finger', () => {
      const core = makeCore({ index: 2, rtl });
      core.touches.drag([200, 422], [80, 422], 200, { release: false });
      const [previous, current, next] = placesOf(core);
      expect(current).toBeCloseTo(-120, 3);
      expect(previous).toBeCloseTo(-120 - side * 410, 3);
      expect(next).toBeCloseTo(-120 + side * 410, 3);
    });

    it('has the current page at 0 exactly once the strip rests', () => {
      const core = makeCore({ rtl });
      expect(core.box(0).pageX).toBe(0);
      core.touches.drag([200, 422], [200 - side * 150, 422], 100);
      core.touches.settle();
      expect(core.frame().currentIndex).toBe(1);
      expect(core.box(1).pageX).toBe(0);
    });

    it('counts the gap between pages from the options', () => {
      const core = makeCore({ index: 1, rtl });
      core.engine.setConfig({ pageGap: 50 });
      expect(placesOf(core)).toEqual([side * -440, 0, side * 440]);
    });

    it('takes the size and the direction from the engine', () => {
      const core = makeCore({ index: 1, rtl: !rtl });
      core.engine.setViewport(844, 390);
      core.engine.setLayoutDirection(rtl);
      expect(placesOf(core)).toEqual([side * -864, 0, side * 864]);
    });
  });

  it('follows the finger to a hundredth of a point in the middle of 100,000 photos', () => {
    const index = 50_000;
    const core = makeCore({
      count: 100_000,
      index,
      mounted: [index - 1, index, index + 1],
    });
    core.touches.drag([300, 422], [299, 422], 10, { release: false });
    let x = 299;
    for (let i = 0; i < 200; i++) {
      x -= [0.05, 1.7, 0.3, 0.01, 2.9][i % 5]! / 2;
      core.touches.now += 8;
      core.touches.move([[1, [x, 422]]]);
      expect(Math.abs(core.box(index).pageX - (x - 300))).toBeLessThan(0.01);
    }
  });

  /** A layout as React Native rounds it: every edge on a whole pixel. */
  const onPixels = (rect: Rect, density: number): Rect => {
    const round = (value: number) =>
      Math.fround(Math.round(value * density) / density);
    const [x, y] = [round(rect.x), round(rect.y)];
    return {
      x,
      y,
      width: Math.fround(round(rect.x + rect.width) - x),
      height: Math.fround(round(rect.y + rect.height) - y),
    };
  };

  /** A viewer whose first photo React has laid out on whole pixels. */
  const roundedCore = (density: number, width = 4000, height = 3000) => {
    const core = makeCore({ mounted: [] });
    const page = { ...pageAt(NOWHERE), content: { width, height } };
    core.viewer.syncPages(5, 0, [page]);
    const laidOut = onPixels(core.engine.fitInfo(0).fit, density);
    core.viewer.syncPages(5, 0, [{ ...page, contentFrame: laidOut }]);
    return { core, laidOut };
  };

  /** How far the left, top, right and bottom edge of the first photo show from where the engine puts them. */
  const edgesOff = (core: TestCore, laidOut: Rect): number[] => {
    const { fit } = core.engine.fitInfo(0);
    const shown = shownAt(core.box(0), laidOut);
    const place = placeOf(core, 0, { ...fit, x: 0, y: 0 });
    return [
      shown.x - place.x,
      shown.y - place.y,
      shown.x + shown.width - place.x - place.width,
      shown.y + shown.height - place.y - place.height,
    ];
  };

  describe.each([3, 2.625])(
    'with a layout on whole pixels at %d pixels per point',
    (density) => {
      it('draws a photo at rest exactly where React laid it out', () => {
        const { core, laidOut } = roundedCore(density);
        expect(laidOut).not.toEqual(FIT);
        expect(core.box(0)).toMatchObject({
          bounds: laidOut,
          x: laidOut.x,
          y: laidOut.y,
          scaleX: 1,
          scaleY: 1,
        });
      });

      it('draws content without a size exactly there too', () => {
        const core = makeCore({ mounted: [] });
        const laidOut = onPixels(PAGE, density);
        const content = { width: 0, height: 0 };
        core.viewer.syncPages(5, 0, [{ ...pageAt(laidOut), content }]);
        const box = core.box(0);
        expect(box).toMatchObject({ scaleX: 1, scaleY: 1 });
        expect(shownAt(box, laidOut)).toEqual(laidOut);
      });

      it.each<[string, (core: TestCore) => void]>([
        [
          'a zoom',
          ({ touches }) => {
            touches.doubleTap([100, 400]);
            touches.settle();
            touches.doubleTap([100, 400]);
          },
        ],
        [
          'a pinch below fit',
          ({ touches }) => touches.pinch([195, 422], 200, 170, 200),
        ],
        [
          'a close drag',
          ({ touches }) =>
            touches.drag([195, 300], [215, 400], 200, { holdMs: 100 }),
        ],
        [
          'a turn to the next photo and back',
          ({ engine, touches }) => {
            touches.drag([300, 422], [100, 422], 100);
            touches.settle();
            engine.command(Command.Previous, 0, touches.now / 1000);
          },
        ],
      ])('has it exactly there again after %s', (_, move) => {
        const { core, laidOut } = roundedCore(density);
        move(core);
        core.touches.settle();
        const box = core.box(0);
        expect(box).toMatchObject({ pageX: 0, scaleX: 1, scaleY: 1 });
        expect(box.x).toBeCloseTo(laidOut.x, 4);
        expect(box.y).toBeCloseTo(laidOut.y, 4);
      });

      it.each([
        [4000, 3000],
        [12000, 3000],
        [5940, 400],
      ])(
        'keeps every edge of a %dx%d photo as close as at rest after a double tap',
        (width, height) => {
          const { core, laidOut } = roundedCore(density, width, height);
          const rest = edgesOff(core, laidOut);
          core.touches.doubleTap([195, 422]);
          core.touches.settle();
          expect(core.frame().scale).toBeGreaterThan(2);
          edgesOff(core, laidOut).forEach((off, i) => {
            expect(Math.abs(off)).toBeLessThan(Math.abs(rest[i]!) + 0.01);
          });
        }
      );

      it('scales it by 2 at twice its size, to a thousandth', () => {
        const { core } = roundedCore(density);
        core.engine.setConfig({ doubleTapScale: 2, doubleTapFillRatio: 1e9 });
        core.touches.doubleTap([195, 422]);
        core.touches.settle();
        expect(core.frame().scale).toBe(2);
        expect(Math.abs(core.box(0).scaleX - 2)).toBeLessThan(0.001);
        expect(Math.abs(core.box(0).scaleY - 2)).toBeLessThan(0.001);
      });

      it('has no step on the way from fit to zoomed and back', () => {
        const { core, laidOut } = roundedCore(density);
        const { touches } = core;
        const rest = edgesOff(core, laidOut);
        touches.pinch([195, 422], 100, 101, 20, { release: false });
        for (let i = 1; i <= 100; i++) {
          const apart = 101 + 300 * Math.sin((i / 100) * Math.PI);
          touches.now += 8;
          touches.move([
            [1, [195 - apart / 2, 422]],
            [2, [195 + apart / 2, 422]],
          ]);
          edgesOff(core, laidOut).forEach((off, edge) => {
            expect(Math.abs(off - rest[edge]!)).toBeLessThan(0.01);
          });
        }
      });

      it('meets the place at rest when the opening flight ends', () => {
        const { core, laidOut } = roundedCore(density);
        core.engine.openFrom(CROPPED, 0);
        let last = core.box(0);
        while (core.frame().transitionPhase === TransitionPhase.Opening) {
          last = core.box(0);
          core.touches.advance(1000 / 120);
        }
        expect(last.clips).toBe(true);
        const before = shownAt(last, laidOut);
        const after = shownAt(core.box(0), laidOut);
        expect(after).toEqual(laidOut);
        for (const side of ['x', 'y', 'width', 'height'] as const) {
          expect(Math.abs(before[side] - after[side])).toBeLessThan(1);
        }
      });
    }
  );

  describe.each<[string, [number, number], [number, number]]>([
    ['a turn', [390, 844], [844, 390]],
    ['a turn back', [844, 390], [390, 844]],
    ['unfolding', [412, 915], [884, 1104]],
    ['folding', [884, 1104], [412, 915]],
  ])('with content that has no size, after %s', (_, before, after) => {
    const [width, height] = after;
    const screen: Rect = { x: 0, y: 0, width, height };
    const old: Rect = { x: 0, y: 0, width: before[0], height: before[1] };
    const noSize = { width: 0, height: 0 };

    /** The page on the new screen, still as React laid it out for the old one. */
    const changed = (move: (core: TestCore) => void = () => {}) => {
      const core = makeCore({ mounted: [] });
      core.setViewport(...before);
      core.viewer.syncPages(5, 0, [{ ...pageAt(old), content: noSize }]);
      move(core);
      core.setViewport(...after);
      return core;
    };

    const zoom = (core: TestCore) => core.zoomTo(2);

    it('keeps its scale and stays in the middle', () => {
      const box = changed().box(0);
      expect(box).toMatchObject({ x: 0, y: 0, scaleX: 1, scaleY: 1 });
      expect(box.bounds).toMatchObject({ width, height });
      expect(middleOf(shownAt(box, old))).toEqual(middleOf(screen));
    });

    it.each<[string, () => TestCore]>([
      ['it is zoomed', () => changed(zoom)],
      [
        'it follows a close drag',
        () => {
          const core = changed();
          const [x, y] = [width / 2, height / 2];
          core.touches.drag([x, y], [x + 20, y + 60], 200, { release: false });
          return core;
        },
      ],
      [
        'it flies out of its thumbnail',
        () => {
          const core = changed();
          core.engine.openFrom(CROPPED, 0);
          core.touches.advance(100);
          return core;
        },
      ],
    ])('is not squashed while %s', (__, start) => {
      const core = start();
      const box = core.box(0);
      const { scale } = core.frame();
      expect(scale).not.toBeCloseTo(1, 2);
      expect(box.scaleX).toBeCloseTo(scale, 5);
      expect(box.scaleY).toBeCloseTo(scale, 5);
      const middle = middleOf(shownAt(box, old));
      const place = middleOf(placeOf(core, 0, screen));
      expect(middle.x).toBeCloseTo(place.x, 2);
      expect(middle.y).toBeCloseTo(place.y, 2);
    });

    it.each<[string, (core: TestCore) => void]>([
      ['at rest', () => {}],
      ['zoomed', zoom],
    ])('does not move when React lays it out again, %s', (__, move) => {
      const core = changed(move);
      const last = core.box(0);
      const covered = shownAt(last, last.bounds);
      const middle = middleOf(shownAt(last, old));
      for (const density of [1, 3, 2.625]) {
        const laidOut = onPixels(screen, density);
        const page = { ...pageAt(laidOut), content: noSize };
        core.viewer.syncPages(5, 0, [page]);
        const box = core.box(0);
        // Rounding moves an edge by half a pixel at most.
        const most = 0.5 / density + 0.01;
        const now = shownAt(box, box.bounds);
        for (const side of ['x', 'y', 'width', 'height'] as const) {
          expect(Math.abs(now[side] - covered[side])).toBeLessThan(most);
        }
        const next = middleOf(shownAt(box, laidOut));
        expect(Math.abs(next.x - middle.x)).toBeLessThan(most);
        expect(Math.abs(next.y - middle.y)).toBeLessThan(most);
        expect(Math.abs(box.scaleX - last.scaleX)).toBeLessThan(0.001);
        expect(Math.abs(box.scaleY - last.scaleY)).toBeLessThan(0.001);
      }
    });
  });

  it.each([
    [0, 0],
    [4000, 0],
    [-4000, 3000],
    [Number.NaN, 3000],
    [4000, Infinity],
  ])('takes a size of %d x %d for none, as the engine does', (w, h) => {
    const core = makeCore({ mounted: [] });
    const content = { width: w, height: h };
    core.viewer.syncPages(5, 0, [{ ...pageAt(PAGE), content }]);
    expect(core.engine.fitInfo(0).fit).toEqual(PAGE);
    core.setViewport(844, 390);
    expect(core.box(0)).toMatchObject({ scaleX: 1, scaleY: 1 });
  });

  it.each<[string, (by: number) => Rect]>([
    ['left', (by) => ({ ...FIT, x: FIT.x + by, width: FIT.width - by })],
    ['top', (by) => ({ ...FIT, y: FIT.y + by, height: FIT.height - by })],
    ['right', (by) => ({ ...FIT, width: FIT.width + by })],
    ['bottom', (by) => ({ ...FIT, height: FIT.height + by })],
  ])(
    'scales a layout whose %s edge is off by more than rounding',
    (_, layout) => {
      const boxOf = (by: number) => {
        const core = makeCore({ mounted: [] });
        core.viewer.syncPages(5, 0, [pageAt(layout(by))]);
        return core.box(0);
      };
      for (const by of [0.9, -0.9]) {
        const { x, y } = layout(by);
        const box = boxOf(by);
        expect(box).toMatchObject({ scaleX: 1, scaleY: 1 });
        expect(box.x).toBeCloseTo(x, 4);
        expect(box.y).toBeCloseTo(y, 4);
      }
      for (const by of [1.5, -1.5]) {
        const box = boxOf(by);
        expect(box.scaleX * box.scaleY).not.toBeCloseTo(1, 4);
        expectRect(shownAt(box, layout(by)), FIT);
      }
    }
  );

  it('lists the pages around the current one and leaves the rest empty', () => {
    const core = makeCore({ index: 2 });
    const indexes = () => core.frame().pages.map((page) => page.index);
    expect(core.frame().pageCount).toBe(3);
    expect(indexes()).toEqual([1, 2, 3]);
    core.engine.command(Command.JumpTo, 4, 0);
    expect(core.frame().pageCount).toBe(2);
    expect(indexes()).toEqual([3, 4, 0]);
    expect(core.frame().pages[2]).toEqual({
      index: 0,
      pageX: 0,
      bounds: NOWHERE,
      x: 0,
      y: 0,
      scaleX: 0,
      scaleY: 0,
      cornerRadius: 0,
      clips: false,
    });
    expect(() => core.box(1)).toThrow('page 1 is not on the strip');
  });

  it('has no pages without photos', () => {
    const frame = makeCore({ count: 0 }).frame();
    expect(frame).toMatchObject({ currentIndex: 0, pageCount: 0, scale: 1 });
    expect(numbersOf(frame).every(Number.isFinite)).toBe(true);
  });

  it.each<[string, number, number]>([
    ['at rest', 0, 1],
    ['during a back gesture', 0.5, 0.95],
  ])(
    'gives the scale and place of the photo a jump goes to before the strip is there, %s',
    (_, back, scale) => {
      const core = makeCore();
      core.zoomTo(2);
      const seconds = secondsOf(core);
      core.engine.back(BackPhase.Start, 0, seconds);
      core.engine.back(BackPhase.Progress, back, seconds);
      core.engine.command(Command.GoTo, 4, seconds);
      const frame = core.frame();
      expect(frame.currentIndex).toBe(4);
      expect(() => core.box(4)).toThrow();
      expect(frame.scale).toBeCloseTo(scale, 5);
      expect(frame.translateX).toBeCloseTo(195 * (1 - scale), 3);
      expect(frame.translateY).toBeCloseTo(422 - 146.25 * scale, 3);
    }
  );

  it('clips only the photo that flies, and only until the viewer is open', () => {
    const core = makeCore();
    const isCut = (page: PageBox) => [page.clips, page.cornerRadius > 0];
    core.engine.openFrom(CROPPED, 0);
    expect(isCut(core.box(0))).toEqual([true, true]);
    expect(isCut(core.box(1))).toEqual([false, false]);
    core.touches.settle();
    expect(isCut(core.box(0))).toEqual([false, false]);
  });

  it('clips during a flight that shows the whole photo too', () => {
    const core = makeCore();
    core.engine.openWithoutTrigger(0);
    const box = core.box(0);
    expect(box).toMatchObject({ bounds: FIT, cornerRadius: 0, clips: true });
    expect(box.scaleX).toBeCloseTo(0.95, 5);
  });

  it('takes the fades and states from the engine', () => {
    const core = makeCore({ index: 1 });
    const { engine, touches } = core;
    const expectSame = () => {
      const out = engine.output();
      const { scale, translateX, translateY } = touches.page();
      expect(core.frame()).toMatchObject({
        currentIndex: out.currentIndex,
        pagerPosition: out.pagerPosition,
        backdropOpacity: out.backdropOpacity,
        chromeOpacity: out.chromeVisibility,
        contentOpacity: out.contentOpacity,
        scale,
        translateX,
        translateY,
        dismissProgress: out.dismissProgress,
        transitionProgress: out.transitionProgress,
        transitionPhase: out.transitionPhase,
        claim: out.claim,
        needsFrame: out.needsFrame,
      });
      return out;
    };
    engine.openFrom(THUMBNAIL, 0);
    touches.advance(100);
    expect(expectSame()).toMatchObject({ transitionPhase: 1, claim: 0 });
    touches.settle();
    touches.drag([195, 422], [205, 442], 200, { release: false });
    expect(expectSame()).toMatchObject({ transitionPhase: 0, claim: 1 });
    engine.command(Command.Close, 0, secondsOf(core));
    engine.setCloseTarget(null);
    touches.advance(60);
    expect(expectSame()).toMatchObject({ transitionPhase: 2, claim: 0 });
  });

  it.each<[string, MountedPage[]]>([
    ['has not mounted', []],
    ['has not laid out yet', [pageAt(NOWHERE)]],
    ['gave no width', [pageAt({ ...FIT, width: 0 })]],
    ['gave no height', [pageAt({ ...FIT, height: 0 })]],
    ['put at no number', [pageAt({ ...FIT, x: Number.NaN })]],
    ['put endlessly far down', [pageAt({ ...FIT, y: Infinity })]],
    ['gave an endless height', [pageAt({ ...FIT, height: Infinity })]],
  ])('draws a page that React %s at its fit rect', (_, pages) => {
    const core = makeCore({ mounted: [] });
    core.viewer.syncPages(5, 0, pages);
    const { fit } = core.engine.fitInfo(0);
    expect(core.box(0)).toMatchObject({
      bounds: fit,
      x: fit.x,
      y: fit.y,
      scaleX: 1,
      scaleY: 1,
    });
  });

  it.each<[string, number, number]>([
    ['has no size', 0, 0],
    ['has no height', 390, 0],
    ['has no width', 0, 844],
    ['has a size that is no number', Number.NaN, Number.NaN],
  ])(
    'shows nothing, in real numbers, while the screen %s',
    (_, width, height) => {
      const core = makeCore({ index: 1 });
      core.setViewport(width, height);
      const expectNothing = () => {
        expect(numbersOf(core.frame()).every(Number.isFinite)).toBe(true);
        expect(core.box(1)).toMatchObject({
          bounds: FIT,
          scaleX: 0,
          scaleY: 0,
          cornerRadius: 0,
        });
      };
      expectNothing();
      core.engine.openFrom(CROPPED, 0);
      expectNothing();
      core.touches.advance(100);
      expectNothing();
      core.engine.command(Command.Close, 0, secondsOf(core));
      core.engine.setCloseTarget(CROPPED);
      core.touches.advance(100);
      expectNothing();
    }
  );

  it('shows nothing of content without a size either while there is no screen', () => {
    const core = makeCore({ sizes: [[0, 0]] });
    core.setViewport(0, 0);
    expect(numbersOf(core.frame()).every(Number.isFinite)).toBe(true);
    expect(core.box(0)).toMatchObject({ scaleX: 0, scaleY: 0 });
  });

  it('takes as many pages as fit into one call, and says so for more', () => {
    const viewer = new ViewerCore(testModule());
    const pages = (count: number) =>
      Array.from({ length: count }, (_, index) => ({ ...pageAt(FIT), index }));
    viewer.setViewport(390, 844);
    viewer.syncPages(28, 27, pages(28));
    expect(viewer.engine.fitInfo(27).fit).toEqual(FIT);
    expect(() => viewer.syncPages(29, 0, pages(29))).toThrow(RangeError);
    viewer.destroy();
  });

  it('cannot be used after it was destroyed', () => {
    const viewer = new ViewerCore(testModule());
    viewer.destroy();
    viewer.destroy();
    const message = 'This engine was destroyed';
    expect(() => viewer.frame()).toThrow(message);
    expect(() => viewer.setViewport(390, 844)).toThrow(message);
    expect(() => viewer.syncPages(1, 0, [])).toThrow(message);
  });
});
