import {
  ALL,
  expectRect,
  FIT,
  makeCore,
  NOWHERE,
  numbersOf,
  PAGE,
  pagesOf,
  secondsOf,
  shownAt,
  SQUARE,
  testModule,
  thumbnail,
  THUMBNAIL,
  type TestCore,
} from './harness';
import { ViewerCore } from '../ViewerCore';
import {
  BackPhase,
  Command,
  EventType,
  TransitionPhase,
  type Commit,
  type MountedPage,
  type PageBox,
  type Position,
  type Rect,
  type ShellFrame,
  type TriggerRect,
} from '../types';

/** A thumbnail that is cut on all four sides. */
const CROPPED: TriggerRect = {
  drawn: { x: 5, y: 100, width: 120, height: 90 },
  clip: { x: 20, y: 110, width: 90, height: 60 },
  cornerRadius: 12,
};

/** The first list, with five photos. */
const FIRST: Commit = {
  revision: 1,
  listRevision: 1,
  itemCount: 5,
  focusIndex: 0,
  jumpRevision: 0,
  jumpAnimated: false,
};

/** The page of the first photo, with the place React gave its content. */
const pageAt = (contentFrame: Rect): MountedPage => ({
  id: 100,
  index: 0,
  content: { width: 4000, height: 3000 },
  zoomable: true,
  fillsPage: false,
  contentFrame,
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

/** Where the viewer is, with only its photo on the screen, or with another one that still shows. */
const at = (
  index: number,
  revision: number,
  settled: boolean,
  shown = index
): Position => ({
  index,
  revision,
  settled,
  firstShown: shown,
  lastShown: shown,
});

const middleOf = ({ x, y, width, height }: Rect) => ({
  x: x + width / 2,
  y: y + height / 2,
});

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
    core.viewer.syncPages(
      FIRST,
      [
        { ...pageAt(FIT), zoomable: false },
        { ...pageAt(FIT), index: 1 },
      ],
      0
    );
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
    core.viewer.syncPages(FIRST, [{ ...pageAt(FIT), index: Number.NaN }], 0);
    expect(core.engine.fitInfo(0).fit).toEqual(PAGE);
  });

  it.each<[string, (core: TestCore) => void]>([
    ['rests', () => {}],
    ['opens from a thumbnail', (core) => core.openFrom(thumbnail(SQUARE), 0)],
    ['opens without one', ({ engine }) => engine.openWithoutTrigger(0)],
    [
      'opens under Reduce Motion',
      ({ engine }) => {
        engine.setReduceMotion(true);
        engine.openWithoutTrigger(0);
      },
    ],
    ['turns a page', ({ engine }) => engine.command(Command.Next, 0, 0)],
    ['zooms', ({ engine }) => engine.command(Command.ZoomIn, 0, 0)],
    [
      'glides',
      (core) => {
        core.zoomTo(3);
        core.touches.drag([195, 422], [235, 442], 60);
      },
    ],
    [
      'springs back to its edge',
      (core) => {
        core.zoomTo(2);
        core.touches.drag([100, 422], [380, 422], 200, { holdMs: 100 });
      },
    ],
    [
      'springs back from a pinch below fit',
      ({ touches }) => touches.pinch([195, 422], 200, 170, 200),
    ],
    [
      'springs back from a close drag',
      ({ touches }) =>
        touches.drag([195, 322], [215, 382], 200, { holdMs: 100 }),
    ],
    ['fades its chrome', ({ touches }) => touches.tap([195, 422])],
  ])('moves nothing after the screen turns when it %s', (_, start) => {
    const core = makeCore({ index: 1 });
    start(core);
    core.touches.advance(30);
    core.setViewport(844, 390);
    const { pages, pageCount } = core.frame();
    for (let i = 0; i < 60; i++) {
      core.touches.advance(1000 / 120);
      expect(core.frame()).toMatchObject({ pages, pageCount });
      expect(core.frame().contentOpacity).toBe(1);
    }
    expect(core.frame().needsFrame).toBe(false);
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

  describe.each<[string, boolean, number]>([
    ['left to right', false, 1],
    ['right to left', true, -1],
  ])('for measure(), in a layout from %s', (_, rtl, side) => {
    const offsetOf = (core: TestCore) => core.viewer.stripOffset();

    it('says how far the pages have moved once the strip rests', () => {
      const core = makeCore({ index: 1, rtl });
      expect(offsetOf(core)).toBe(side * 410);
      core.engine.command(Command.Next, 0, 0);
      expect(offsetOf(core)).toBeNull();
      core.touches.advance(100);
      expect(offsetOf(core)).toBeNull();
      core.touches.settle();
      expect(offsetOf(core)).toBe(side * 820);
      core.zoomTo(2);
      expect(offsetOf(core)).toBe(side * 820);
    });

    it('counts with the screen and the gap of now', () => {
      const core = makeCore({ index: 2, rtl });
      core.setViewport(844, 390);
      expect(offsetOf(core)).toBe(side * 1728);
      core.engine.setConfig({ pageGap: 0 });
      expect(offsetOf(core)).toBe(side * 1688);
    });

    it('is exact in the middle of 100,000 photos', () => {
      const core = makeCore({
        count: 100_000,
        index: 50_001,
        rtl,
        mounted: [],
      });
      core.engine.setConfig({ pageGap: 20.5 });
      expect(offsetOf(core)).toBe(side * 50_001 * 410.5);
    });
  });

  it('has no offset for measure() without a screen and once it closes', () => {
    const core = makeCore({ index: 1 });
    core.setViewport(0, 0);
    expect(core.viewer.stripOffset()).toBeNull();
    core.setViewport(390, 844);
    core.engine.command(Command.Close, 0, 0);
    core.touches.settle();
    expect(core.eventsOf(EventType.Closed)).toHaveLength(1);
    expect(core.viewer.stripOffset()).toBeNull();
  });

  it('starts at 0 again when the list gets empty', () => {
    const core = makeCore({ index: 3 });
    core.edit(0, []);
    expect(core.viewer.stripOffset()).toBe(0);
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
    core.viewer.syncPages(FIRST, [page], 0);
    const laidOut = onPixels(core.engine.fitInfo(0).fit, density);
    core.viewer.syncPages(FIRST, [{ ...page, contentFrame: laidOut }], 0);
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
        core.viewer.syncPages(FIRST, [{ ...pageAt(laidOut), content }], 0);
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
      core.viewer.syncPages(FIRST, [{ ...pageAt(old), content: noSize }], 0);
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
        core.viewer.syncPages(FIRST, [page], 0);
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
    core.viewer.syncPages(FIRST, [{ ...pageAt(PAGE), content }], 0);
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
        core.viewer.syncPages(FIRST, [pageAt(layout(by))], 0);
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
    'gives the scale and place of the photo the strip goes to before it is there, %s',
    (_, back, scale) => {
      const core = makeCore();
      core.zoomTo(2);
      const seconds = secondsOf(core);
      core.engine.back(BackPhase.Start, 0, seconds);
      core.engine.back(BackPhase.Progress, back, seconds);
      for (let i = 0; i < 4; i++) core.engine.command(Command.Next, 0, seconds);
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

  it('shows nothing before it opens and after it has closed', () => {
    const core = makeCore({ index: 1, open: false });
    const { engine, touches } = core;
    const fades = () => {
      const { backdropOpacity, chromeOpacity, contentOpacity } = core.frame();
      return [backdropOpacity, chromeOpacity, contentOpacity];
    };
    expect(fades()).toEqual([0, 0, 0]);
    expect(core.box(1)).toMatchObject({ bounds: FIT, scaleX: 1 });
    core.openFrom(thumbnail(SQUARE), 0);
    expect(fades()).toEqual([0, 0, 1]);
    touches.settle();
    expect(fades()).toEqual([1, 1, 1]);
    core.closeInto(thumbnail(SQUARE));
    touches.advance(50);
    expect(core.frame().contentOpacity).toBe(1);
    touches.settle();
    expect(core.eventsOf(EventType.Closed)).toHaveLength(1);
    expect(fades()).toEqual([0, 0, 0]);
    engine.openAtOnce();
    expect(fades()).toEqual([1, 1, 1]);
    engine.command(Command.Close, 0, secondsOf(core));
    engine.finishClose();
    expect(fades()).toEqual([0, 0, 0]);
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
    core.viewer.syncPages(FIRST, pages, 0);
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
    const commit = { ...FIRST, itemCount: 64, focusIndex: 63 };
    viewer.syncPages(commit, pages(64), 0);
    expect(viewer.engine.fitInfo(63).fit).toEqual(FIT);
    expect(() => viewer.syncPages(FIRST, pages(65), 0)).toThrow(RangeError);
    viewer.destroy();
  });

  it('cannot be used after it was destroyed', () => {
    const viewer = new ViewerCore(testModule());
    viewer.destroy();
    viewer.destroy();
    const message = 'This engine was destroyed';
    expect(() => viewer.frame()).toThrow(message);
    expect(() => viewer.setViewport(390, 844)).toThrow(message);
    expect(() => viewer.syncPages(FIRST, [], 0)).toThrow(message);
    expect(() => viewer.takePosition()).toThrow(message);
    expect(() => viewer.revision()).toThrow(message);
    expect(() => viewer.stripOffset()).toThrow(message);
    const from = thumbnail(SQUARE);
    expect(() => viewer.openFrom(from, 0)).toThrow(message);
    expect(() => viewer.setCloseTarget(from)).toThrow(message);
    expect(() => viewer.setPicture(0, SQUARE)).toThrow(message);
    expect(() => viewer.setDrawn(0, SQUARE)).toThrow(message);
    expect(() => viewer.pictureRect(0)).toThrow(message);
  });
});

describe('React commits', () => {
  it('keeps the photo on screen when photos are added before it', () => {
    const core = makeCore({ index: 2 });
    core.edit(8, [
      [101, 4],
      [102, 5],
      [103, 6],
    ]);
    expect(core.frame().currentIndex).toBe(5);
  });

  it('shows the photo React names when the current one is removed', () => {
    const core = makeCore({ index: 2 });
    core.edit(
      4,
      [
        [101, 1],
        [103, 2],
        [104, 3],
      ],
      { focus: 2 }
    );
    expect(core.eventsOf(EventType.IndexChanged)).toEqual([
      expect.objectContaining({ index: 2 }),
    ]);
  });

  it('starts at fit when another photo takes the place of the current one', () => {
    const core = makeCore({ index: 2 });
    core.zoomTo(2);
    core.edit(
      5,
      [
        [101, 1],
        [900, 2],
        [103, 3],
      ],
      { focus: 2 }
    );
    expect(core.frame()).toMatchObject({ currentIndex: 2, scale: 1 });
  });

  it('stays with a photo that is not mounted while photos are added before it', () => {
    const core = makeCore({ count: 12, index: 2, mounted: [0, 1, 2, 3, 4] });
    core.engine.command(Command.JumpTo, 7, 0);
    core.edit(
      15,
      [
        [100, 3],
        [101, 4],
        [102, 5],
        [103, 6],
        [104, 7],
      ],
      { focus: 5 }
    );
    expect(core.frame().currentIndex).toBe(10);
  });

  it('changes nothing when React only moves its window of pages', () => {
    const core = makeCore({ index: 2 });
    core.zoomTo(2);
    core.sync(
      5,
      [
        [103, 3],
        [104, 4],
      ],
      { focus: 4 }
    );
    expect(core.frame()).toMatchObject({ currentIndex: 2 });
    expect(core.frame().scale).toBeCloseTo(2, 2);
    expect(core.eventsOf(EventType.IndexChanged)).toHaveLength(0);
  });

  it('takes no other number of a commit with the same revision', () => {
    const core = makeCore({ index: 2 });
    const before = core.frame();
    const others = { listRevision: 7, itemCount: 9, focusIndex: 4 };
    const commit = { ...FIRST, ...others, jumpRevision: 7 };
    core.viewer.syncPages(commit, [], 0);
    expect(core.frame()).toEqual(before);
    core.engine.command(Command.GoTo, 8, 0);
    expect(core.frame().currentIndex).toBe(4);
  });

  it('goes to a photo that comes with the same commit', () => {
    const core = makeCore({ index: 2 });
    core.edit(
      6,
      [
        [200, 0],
        [100, 1],
        [101, 2],
        [102, 3],
        [103, 4],
      ],
      { focus: 0, jump: 'instant' }
    );
    expect(core.frame()).toMatchObject({ currentIndex: 0, pagerPosition: 0 });
  });

  it('slides to the photo of an animated jump from the photo on screen', () => {
    const core = makeCore({ index: 2 });
    core.edit(
      5,
      [
        [101, 1],
        [102, 2],
        [103, 3],
      ],
      { focus: 3, jump: 'animated' }
    );
    expect(core.frame()).toMatchObject({ currentIndex: 3, pagerPosition: 2 });
  });

  it('takes a jump once', () => {
    const core = makeCore({ index: 2 });
    core.edit(
      5,
      [
        [102, 2],
        [103, 3],
      ],
      { focus: 3, jump: 'instant' }
    );
    core.engine.command(Command.JumpTo, 2, 0);
    core.edit(
      6,
      [
        [102, 2],
        [103, 3],
      ],
      { focus: 3 }
    );
    expect(core.frame().currentIndex).toBe(2);
  });

  describe('with a commit that only asks for a jump', () => {
    it('slides on from its photo when that has no page any more', () => {
      const core = makeCore({ index: 1 });
      core.goTo(2, pagesOf({ 102: 2, 103: 3 }));
      expect(core.frame()).toMatchObject({ currentIndex: 2, pagerPosition: 1 });
      expect(indexesSent(core)).toEqual([]);
      core.touches.settle();
      expect(indexesSent(core)).toEqual([2]);
    });

    it('leaves the strip under a finger when none of its photos has a page any more', () => {
      const core = makeCore({ index: 1 });
      core.touches.drag([300, 422], [200, 422], 100, { release: false });
      core.goTo(4, pagesOf({ 104: 4 }));
      expect(core.box(1).pageX).toBeCloseTo(-100, 3);
      core.touches.now += 8;
      core.touches.move([[1, [150, 422]]]);
      expect(core.box(1).pageX).toBeCloseTo(-150, 3);
      core.touches.advance(100);
      core.touches.release();
      core.touches.settle();
      expect(core.frame().currentIndex).toBe(2);
      expect(indexesSent(core)).toEqual([2]);
    });
  });

  it('says where it is when it heads for another photo, takes a revision or comes to rest', () => {
    const core = makeCore({ index: 1 });
    expect(core.takePosition()).toEqual(at(1, 1, true));
    expect(core.takePosition()).toBeNull();
    core.engine.command(Command.Next, 0, 0);
    expect(core.takePosition()).toEqual(at(2, 1, false, 1));
    expect(core.takePosition()).toBeNull();
    core.touches.settle();
    expect(core.takePosition()).toEqual(at(2, 1, true));
    core.edit(6, [
      [101, 1],
      [102, 2],
      [103, 3],
    ]);
    expect(core.takePosition()).toEqual(at(2, 2, true));
  });

  /** Every frame and event of a motion, with something done before each frame. */
  const play = (
    move: (core: TestCore) => void,
    beforeFrame: (core: TestCore) => void = () => {}
  ) => {
    const core = makeCore({ index: 2 });
    const { touches } = core;
    const frames: ShellFrame[] = [];
    const run = touches.frame.bind(touches);
    touches.frame = () => {
      beforeFrame(core);
      const more = run();
      frames.push(core.frame());
      return more;
    };
    move(core);
    touches.advance(1000);
    return { frames, events: touches.events };
  };

  describe.each<[string, 'sync' | 'edit']>([
    ['the same revision', 'sync'],
    ['a new revision', 'edit'],
  ])('with %s and the same list', (_, commit) => {
    it.each<[string, (core: TestCore) => void]>([
      ['the opening', ({ engine }) => engine.openFrom(CROPPED, 0)],
      ['a zoom', ({ touches }) => touches.doubleTap([100, 400])],
      [
        'a pinch',
        ({ touches }) =>
          touches.pinch([195, 422], 100, 180, 200, { pan: [40, 30] }),
      ],
      [
        'a pan that glides',
        (core) => {
          core.zoomTo(3);
          core.touches.drag([195, 422], [235, 442], 60);
        },
      ],
      [
        'a zoomed photo pushed past its edge',
        (core) => {
          core.zoomTo(2);
          core.touches.drag([100, 422], [380, 422], 200, { holdMs: 100 });
        },
      ],
      ['a page turn', ({ engine }) => engine.command(Command.Next, 0, 0)],
      [
        'a slide over several pages',
        ({ engine }) => {
          engine.command(Command.Next, 0, 0);
          engine.command(Command.Next, 0, 0);
        },
      ],
      [
        'a slide that leaves a photo out',
        ({ engine }) => engine.command(Command.GoTo, 0, 0),
      ],
      ['a swipe', ({ touches }) => touches.drag([300, 422], [180, 422], 200)],
      [
        'a swipe back that pulls further than a page',
        ({ touches }) => {
          touches.drag([300, 422], [100, 422], 100);
          touches.advance(40);
          touches.drag([20, 422], [380, 422], 200, { release: false });
          touches.drag([380, 422], [300, 422], 200);
        },
      ],
      [
        'a close drag',
        ({ touches }) =>
          touches.drag([195, 322], [215, 422], 200, { holdMs: 100 }),
      ],
      [
        'the closing',
        ({ engine }) => {
          engine.command(Command.Close, 0, 0);
          engine.setCloseTarget(CROPPED);
        },
      ],
      [
        'a close out of the screen',
        ({ touches }) => touches.drag([195, 400], [195, 460], 50),
      ],
      [
        'the opening of a photo without a size',
        (core) => {
          core.sync(5, ALL, { sizes: { 2: [0, 0] } });
          core.openFrom(thumbnail(SQUARE), 0);
        },
      ],
      [
        'the closing of a photo without a size',
        (core) => {
          core.sync(5, ALL, { sizes: { 2: [0, 0] } });
          core.closeInto(thumbnail(SQUARE));
        },
      ],
    ])('goes on with %s as if no commit came', (__, move) => {
      const alone = play(move);
      expect(play(move, (core) => core[commit](5, ALL))).toEqual(alone);
      expect(alone.frames.length).toBeGreaterThan(100);
    });
  });

  const indexesSent = (core: TestCore) =>
    core.eventsOf(EventType.IndexChanged).map((event) => event.index);

  it('keeps the photo under the finger when photos are added before it in the middle of a swipe', () => {
    const core = makeCore({ index: 2 });
    core.touches.drag([300, 422], [240, 422], 100, { release: false });
    core.edit(8, pagesOf({ 101: 4, 102: 5, 103: 6 }));
    expect(core.box(5).pageX).toBeCloseTo(-60, 3);
    expect(core.box(6).pageX).toBeCloseTo(350, 3);
    core.touches.now += 8;
    core.touches.move([[1, [120, 422]]]);
    expect(core.box(5).pageX).toBeCloseTo(-180, 3);
    core.touches.release();
    core.touches.settle();
    expect(core.frame().currentIndex).toBe(6);
    expect(indexesSent(core)).toEqual([5, 6]);
  });

  describe('while the next photo comes in', () => {
    const turning = (sizes: Array<[number, number]> = []) => {
      const core = makeCore({ index: 2, sizes });
      core.engine.command(Command.Next, 0, 0);
      core.touches.advance(60);
      expect(core.frame().pagerPosition).toBeLessThan(2.9);
      return core;
    };

    it.each<[string, number, Record<number, number>, number]>([
      ['is removed', 4, { 101: 1, 103: 2, 104: 3 }, 2],
      ['gets a photo between them', 6, { 102: 2, 900: 3, 103: 4 }, 4],
      ['changes sides', 5, { 104: 0, 103: 1, 102: 2, 101: 3 }, 1],
    ])(
      'shows it at once when the photo that leaves %s',
      (_, count, indexes, index) => {
        const core = turning();
        core.edit(count, pagesOf(indexes));
        expect(core.frame()).toMatchObject({
          currentIndex: index,
          pagerPosition: index,
          needsFrame: false,
        });
        expect(indexesSent(core)).toEqual([index]);
      }
    );

    it('goes on when photos are added before and after both', () => {
      const core = turning();
      const { pageX } = core.box(3);
      core.edit(9, pagesOf({ 101: 3, 102: 4, 103: 5, 104: 6 }));
      expect(core.box(5).pageX).toBeCloseTo(pageX, 3);
      expect(indexesSent(core)).toEqual([]);
      core.touches.settle();
      expect(indexesSent(core)).toEqual([5]);
    });

    it('goes on when the photo that leaves was never mounted', () => {
      const core = makeCore({ index: 2, mounted: [3, 4] });
      core.engine.command(Command.Next, 0, 0);
      core.touches.advance(60);
      const { pageX } = core.box(3);
      core.edit(6, pagesOf({ 103: 3, 104: 4 }));
      expect(core.box(3).pageX).toBe(pageX);
    });
  });

  describe.each<[string, number, Record<number, number>, number]>([
    ['next', -1, { 101: 1, 102: 2, 104: 3 }, 2],
    ['previous', 1, { 100: 0, 102: 1, 103: 2 }, 1],
  ])('when the %s photo is removed in a swipe', (_, side, indexes, index) => {
    it.each<[string, number, [number, number], boolean]>([
      ['goes on when only the gap shows', 15, [4000, 3000], true],
      ['goes on when only a black bar shows', 100, [1000, 4000], true],
      ['ends when the photo shows', 25, [4000, 3000], false],
      ['ends when it shows beside a black bar', 115, [1000, 4000], false],
    ])('%s, %d points away', (__, by, size, goesOn) => {
      const sizes: Array<[number, number]> = [
        [4000, 3000],
        size,
        [4000, 3000],
        size,
      ];
      const core = makeCore({ index: 2, sizes });
      const to = 200 + side * by;
      core.touches.drag([200, 422], [to, 422], 50, { release: false });
      core.edit(4, pagesOf(indexes));
      expect(core.box(index).pageX).toBeCloseTo(goesOn ? side * by : 0, 3);
      core.touches.now += 8;
      core.touches.move([[1, [to + side * 10, 422]]]);
      const moved = goesOn ? side * (by + 10) : 0;
      expect(core.box(index).pageX).toBeCloseTo(moved, 3);
    });
  });

  it.each<[string, Record<number, number>, number, boolean]>([
    ['goes on with', { 100: 3, 101: 4, 102: 5, 105: 8 }, 8, true],
    ['ends', { 100: 0, 101: 1, 102: 2, 900: 3, 105: 8 }, 8, false],
  ])(
    '%s a slide to a far photo when photos are added',
    (_, indexes, index, goesOn) => {
      const core = makeCore({ count: 6, mounted: [0, 1, 2, 5] });
      core.engine.command(Command.GoTo, 5, 0);
      core.touches.advance(40);
      const { pagerPosition } = core.frame();
      expect(pagerPosition).toBeLessThan(2);
      core.edit(9, pagesOf(indexes));
      expect(core.frame().currentIndex).toBe(index);
      const moved = core.frame().pagerPosition - index;
      expect(moved).toBeCloseTo(goesOn ? pagerPosition - 5 : 0, 4);
    }
  );

  describe('during a slide between two photos that are far apart', () => {
    const PAGES = [1, 2, 3, 4, 5, 48, 49, 50, 51, 52];

    /** The pages of the first list, each with its photo at a new index, or gone when that is no number. */
    const pagesAt = (indexOf: (index: number) => number) =>
      PAGES.map((i): [id: number, index: number] => [
        100 + i,
        indexOf(i),
      ]).filter(([, index]) => !Number.isNaN(index));

    /** On the way from one of 60 photos to another one, which is still this many points away. */
    const sliding = (from: number, to: number, left = 200) => {
      const mounted = PAGES;
      const core = makeCore({ count: 60, index: from, mounted });
      core.engine.command(Command.GoTo, to, 0);
      const away = () => Math.abs(core.box(to).pageX);
      core.touches.advanceUntil(() => away() < left);
      return { core, pageX: core.box(to).pageX };
    };

    const listedIn = ({ pages, pageCount }: ShellFrame) =>
      pages.slice(0, pageCount).map((page) => page.index);

    it('goes on under the new numbers when photos are added before both', () => {
      const { core, pageX } = sliding(3, 50);
      core.edit(
        65,
        pagesAt((i) => i + 5)
      );
      expect(listedIn(core.frame())).toEqual([8, 55, 56]);
      expect(core.box(55).pageX).toBeCloseTo(pageX, 3);
      expect(core.box(8).pageX).toBeCloseTo(pageX - 410, 3);
      expect(indexesSent(core)).toEqual([]);
      core.touches.settle();
      expect(listedIn(core.frame())).toEqual([54, 55, 56]);
      expect(indexesSent(core)).toEqual([55]);
    });

    it('ends on its photo when others are added between the two', () => {
      const { core } = sliding(3, 50);
      core.edit(
        65,
        pagesAt((i) => (i < 10 ? i : i + 5))
      );
      expect(core.frame()).toMatchObject({
        currentIndex: 55,
        pagerPosition: 55,
        needsFrame: false,
      });
      expect(indexesSent(core)).toEqual([55]);
    });

    it('goes on when a photo that is left out gets another key', () => {
      const { core, pageX } = sliding(3, 50);
      const pages = pagesAt((i) => (i === 49 ? NaN : i));
      core.edit(60, [...pages, [900, 49]]);
      expect(core.box(50).pageX).toBe(pageX);
      expect(core.box(3).pageX).toBeCloseTo(pageX - 410, 3);
    });

    it.each([
      ['left to right', false],
      ['right to left', true],
    ])(
      'goes on when that photo was zoomed further than the list is long, %s',
      (_, rtl) => {
        const sizes: Array<[number, number]> = [
          [4000, 3000],
          [30000, 100],
        ];
        const core = makeCore({ count: 4, index: 1, sizes, rtl });
        const { engine, touches } = core;
        touches.doubleTap([195, 422]);
        touches.settle();
        engine.command(Command.Next, 0, secondsOf(core));
        touches.advanceUntil(() => Math.abs(core.box(1).pageX) > 390);
        expect(core.box(1).scaleX * 390).toBeGreaterThan(2 * 4 * 410);
        engine.command(Command.GoTo, 0, secondsOf(core));
        touches.advance(20);
        expect(listedIn(core.frame())).toEqual([0, 2, 3]);
        const { pageX } = core.box(0);
        core.edit(4, pagesOf({ 100: 0, 901: 1, 102: 2, 103: 3 }));
        expect(core.box(0).pageX).toBe(pageX);
      }
    );

    it.each([
      ['before', 3, 50, 50, 40],
      ['after', 50, 3, 11, 3],
    ])(
      'stays under the finger when the photos %s it leave the list and none of them shows',
      (_, from, to, count, index) => {
        const { core, pageX } = sliding(from, to, 15);
        core.touches.down(1, [200, 422]);
        expect(core.box(to).pageX).toBe(pageX);
        const moved = index - to;
        core.edit(
          count,
          pagesAt((i) => (i + moved >= 0 && i < to + 8 ? i + moved : NaN))
        );
        // Nothing is left out any more, so the list goes on on both sides.
        expect(listedIn(core.frame())).toEqual([index - 1, index, index + 1]);
        expect(core.box(index).pageX).toBeCloseTo(pageX, 3);
        const { pagerPosition } = core.frame();
        expect(Math.abs(pagerPosition - index)).toBeCloseTo(15 / 410, 1);
        for (const x of [211, 251]) {
          core.touches.now += 8;
          core.touches.move([[1, [x, 422]]]);
        }
        expect(core.box(index).pageX).toBeCloseTo(pageX + 40, 3);
        core.touches.advance(100);
        core.touches.release();
        core.touches.settle();
        expect(core.frame()).toMatchObject({
          currentIndex: index,
          pagerPosition: index,
        });
        expect(indexesSent(core)).toEqual([index]);
      }
    );
  });

  describe('while its photo is not mounted', () => {
    /** At photo 7 with 0 to 4 mounted, or at photo 1 with 4 to 8. */
    const away = (forward = true) => {
      const mounted = forward ? [0, 1, 2, 3, 4] : [4, 5, 6, 7, 8];
      const core = makeCore({ count: 12, index: mounted[2], mounted });
      core.engine.command(Command.JumpTo, forward ? 7 : 1, 0);
      core.eventsOf(EventType.IndexChanged);
      core.touches.events.length = 0;
      return core;
    };

    it('moves with the nearest page after it too', () => {
      const core = away(false);
      core.edit(14, pagesOf({ 104: 5, 105: 7, 106: 8 }));
      expect(core.frame().currentIndex).toBe(2);
    });

    it.each<[string, number, Record<number, number>, number]>([
      ['moves with the nearest page', 14, { 100: 0, 103: 4, 104: 6 }, 9],
      ['skips a page that left', 12, { 100: 0, 102: 2, 103: 4 }, 8],
      ['ends at the last photo', 6, { 100: 0, 101: 1, 104: 4 }, 5],
      ['goes where React says when no page stayed', 9, { 900: 0, 901: 1 }, 6],
    ])('%s', (_, count, indexes, index) => {
      const core = away();
      core.edit(count, pagesOf(indexes), { focus: 6 });
      expect(core.frame().currentIndex).toBe(index);
      expect(indexesSent(core)).toEqual([index]);
    });
  });

  it.each([
    [7, 3],
    [-1, 0],
  ])(
    'takes a photo React names at %d for the one at %d of 4',
    (focus, index) => {
      const core = makeCore({ index: 2 });
      core.edit(4, pagesOf({ 100: 0, 101: 1, 103: 2 }), { focus });
      expect(core.frame().currentIndex).toBe(index);
      core.edit(4, pagesOf({ 100: 0, 101: 1, 103: 2 }), {
        focus,
        jump: 'instant',
      });
      expect(core.frame().currentIndex).toBe(index);
    }
  );

  it('starts at the photo React names when an empty list fills, also with a jump', () => {
    const core = makeCore({ index: 3 });
    core.edit(0, []);
    expect(core.frame()).toMatchObject({ currentIndex: 0, pageCount: 0 });
    core.eventsOf(EventType.IndexChanged);
    core.touches.events.length = 0;
    core.edit(4, pagesOf({ 200: 0, 201: 1, 202: 2, 203: 3 }), {
      focus: 1,
      jump: 'animated',
    });
    expect(core.frame()).toMatchObject({
      currentIndex: 1,
      pagerPosition: 1,
      needsFrame: false,
    });
    expect(indexesSent(core)).toEqual([]);
  });

  it('gives every page its own size again after photos were added between them', () => {
    const sizes: Array<[number, number]> = [
      [4000, 3000],
      [3000, 4000],
      [4000, 3000],
      [1000, 4000],
    ];
    const core = makeCore({ index: 2, sizes });
    const fits = [1, 2, 3].map((i) => core.engine.fitInfo(i).fit);
    core.edit(7, pagesOf({ 101: 1, 900: 2, 901: 3, 102: 4, 103: 5 }));
    const now = [1, 4, 5].map((i) => core.engine.fitInfo(i).fit);
    expect(now).toEqual(fits);
  });

  it('takes a size that becomes known without a new revision', () => {
    const core = makeCore({ sizes: [[0, 0]] });
    expect(core.engine.fitInfo(0).fit).toEqual(PAGE);
    core.sync(5, ALL, { sizes: { 0: [4000, 3000] } });
    expect(core.engine.fitInfo(0).fit).toEqual(FIT);
  });

  it('sends the number of a photo in the list of the last revision', () => {
    const core = makeCore({ index: 2 });
    expect(core.revision()).toBe(1);
    core.edit(8, pagesOf({ 101: 4, 102: 5, 103: 6 }));
    expect(core.revision()).toBe(2);
    expect(indexesSent(core)).toEqual([5]);
    core.sync(8, pagesOf({ 102: 5 }));
    expect(core.revision()).toBe(2);
  });

  it('refuses a jump while a finger is on the screen, and says that it is still at the old photo', () => {
    const core = makeCore({ index: 2 });
    core.takePosition();
    core.touches.down(1, [195, 422]);
    core.edit(5, pagesOf({ 102: 2, 104: 4 }), { focus: 4, jump: 'instant' });
    expect(core.frame().currentIndex).toBe(2);
    expect(core.takePosition()).toEqual(at(2, 2, true));
  });

  it('takes a jump whose own commit it never saw', () => {
    const core = makeCore({ index: 2 });
    const jump = { focusIndex: 4, jumpRevision: 2, jumpAnimated: false };
    const pages = [2, 4].map((index) => ({
      ...pageAt(FIT),
      id: 100 + index,
      index,
    }));
    core.viewer.syncPages({ ...FIRST, revision: 3, ...jump }, pages, 0);
    expect(core.frame().currentIndex).toBe(4);
  });

  it('starts an animated jump when its commit comes, however long nothing moved', () => {
    const core = makeCore({ index: 2 });
    core.touches.settle();
    core.touches.now += 10_000;
    core.edit(5, ALL, { focus: 3, jump: 'animated' });
    core.touches.advance(1000 / 120);
    expect(core.frame().pagerPosition).toBeLessThan(2.1);
    core.touches.settle();
    expect(core.frame().pagerPosition).toBe(3);
  });

  it('has no position without photos', () => {
    const core = makeCore({ count: 0 });
    expect(core.takePosition()).toBeNull();
    core.edit(5, ALL, { focus: 3 });
    expect(core.takePosition()).toEqual(at(3, 2, true));
    core.edit(0, []);
    expect(core.takePosition()).toBeNull();
  });

  it.each<[string, (core: TestCore) => void, boolean]>([
    ['at rest', () => {}, true],
    [
      'while a finger rests on it',
      ({ touches }) => touches.down(1, [9, 9]),
      true,
    ],
    ['while it opens', ({ engine }) => engine.openFrom(CROPPED, 0), true],
    ['while it zooms', ({ touches }) => touches.doubleTap([195, 422]), true],
    [
      'while it follows a close drag',
      ({ touches }) =>
        touches.drag([195, 322], [195, 422], 200, { release: false }),
      true,
    ],
    [
      'while it closes',
      ({ engine }) => engine.command(Command.Close, 0, 0),
      true,
    ],
    [
      'while a finger holds the strip half a point off',
      ({ touches }) =>
        touches.drag([200, 422], [199.5, 422], 50, { release: false }),
      false,
    ],
    [
      'while the strip springs back',
      ({ touches }) => {
        touches.drag([200, 422], [150, 422], 200, { holdMs: 100 });
        touches.advance(30);
      },
      false,
    ],
  ])('says whether the strip rests on the photo %s', (_, move, settled) => {
    const index = 50_000;
    const near = [index - 1, index, index + 1];
    const core = makeCore({ count: 100_000, index, mounted: near });
    move(core);
    expect(core.takePosition()).toMatchObject({ index, revision: 1, settled });
  });

  describe.each<[string, boolean]>([
    ['left to right', false],
    ['right to left', true],
  ])('in a layout from %s', (_, rtl) => {
    it.each<[string, number, number, number, [number, number]]>([
      ['both photos of a turn', 7, 8, 205, [7, 8]],
      ['both photos of a far slide', 3, 50, 205, [3, 50]],
      ['both photos of a far slide back', 50, 3, 205, [3, 50]],
      ['only the photo itself beside a gap', 3, 50, 15, [3, 3]],
      ['only the photo that is nearly there', 3, 50, 395, [50, 50]],
    ])('says that %s show', (__, from, to, points, shown) => {
      const core = makeCore({ count: 60, index: from, rtl, mounted: [] });
      core.engine.command(Command.GoTo, to, 0);
      while (Math.abs(core.box(from).pageX) < points) core.touches.advance(1);
      core.takePosition();
      core.engine.command(Command.GoTo, 57, secondsOf(core));
      const [firstShown, lastShown] = shown;
      expect(core.takePosition()).toEqual({
        ...at(57, 1, false),
        firstShown,
        lastShown,
      });
    });
  });

  it('says its photo when nothing shows', () => {
    const core = makeCore({ index: 1 });
    core.engine.setConfig({ pageGap: 900 });
    core.engine.command(Command.Next, 0, 0);
    core.touches.advanceUntil(() => core.box(1).pageX < -400);
    expect(core.box(2).pageX).toBeGreaterThan(400);
    core.engine.command(Command.Next, 0, secondsOf(core));
    expect(core.takePosition()).toEqual(at(3, 1, false));
  });

  it('has no news when the strip comes back to the photo it was at', () => {
    const core = makeCore({ index: 2 });
    core.takePosition();
    core.touches.drag([200, 422], [150, 422], 200, { holdMs: 100 });
    expect(core.takePosition()).toBeNull();
    core.touches.settle();
    expect(core.takePosition()).toBeNull();
  });
});
