import {
  ALL,
  expectRect,
  FIT,
  FRAME,
  freeEngines,
  makeCore,
  NOWHERE,
  numbersOf,
  PAGE,
  pagesOf,
  play,
  secondsOf,
  shownAt,
  SQUARE,
  thumbnail,
  type CoreOptions,
  type TestCore,
} from './harness';
import {
  Claim,
  CloseReason,
  Command,
  EventType,
  TransitionPhase,
  type Rect,
  type ShellFrame,
  type Thumbnail,
} from '../types';

const BOX: Rect = { x: 20, y: 100, width: 90, height: 90 };
/** The picture of a 4:3 thumbnail. */
const WIDE: Rect = { ...BOX, width: 120 };
/** A square view in the middle of it. */
const MIDDLE: Rect = { ...BOX, x: 35 };
/** A picture that does not fill its square view, with bars above and below. */
const BARS: Rect = { ...BOX, y: 115, height: 60 };
/** Where a square photo fits on the screen of makeCore. */
const SQUARE_FIT: Rect = { x: 0, y: 227, width: 390, height: 390 };

const fitOf = (core: TestCore, index = 0) => core.engine.fitInfo(index).fit;

/** Where the thumbnail's picture shows on the page of a photo. */
const pictureAt = (core: TestCore, index = 0) =>
  shownAt(core.box(index), core.pictureRect(index));

const edgesOf = ({ x, y, width, height }: Rect) => [
  x,
  y,
  x + width,
  y + height,
];
/** How far the edge of a rect that moved most is from where it was. */
const moved = (from: Rect, to: Rect) => {
  const [before, after] = [edgesOf(from), edgesOf(to)];
  return Math.max(...after.map((edge, i) => Math.abs(edge - before[i]!)));
};

/** The part of a page that shows. */
const seenAt = (core: TestCore, index = 0) => {
  const box = core.box(index);
  return shownAt(box, box.clips ? box.bounds : PAGE);
};

it('opens a photo of unknown size in the shape of its thumbnail', () => {
  const core = makeCore({ sizes: [[0, 0]] });
  core.openFrom(thumbnail(SQUARE), 0);
  const first = core.box(0);
  expect(first).toMatchObject({ x: 20, y: 100 });
  expect(first.scaleX).toBeCloseTo(first.scaleY, 5);
  expectRect(first.bounds, { x: 0, y: 227, width: 390, height: 390 });
});

it.each<[string, Rect, [number, number], Rect, Rect]>([
  [
    'the same shape',
    { ...BOX, width: 120 },
    [4000, 3000],
    { ...BOX, width: 120 },
    { x: 0, y: 0, width: 1, height: 1 },
  ],
  [
    'a square crop of a wide photo',
    BOX,
    [3000, 2000],
    { x: -2.5, y: 100, width: 135, height: 90 },
    { x: 1 / 6, y: 0, width: 2 / 3, height: 1 },
  ],
  [
    'a square crop of a tall photo',
    BOX,
    [2000, 3000],
    { x: 20, y: 77.5, width: 90, height: 135 },
    { x: 0, y: 1 / 6, width: 1, height: 2 / 3 },
  ],
  [
    'a photo of unknown size',
    BOX,
    [0, 0],
    BOX,
    { x: 0, y: 0, width: 1, height: 1 },
  ],
])('opens from a thumbnail with %s', (_, picture, size, whole, share) => {
  const core = makeCore({ sizes: [size] });
  core.openFrom(thumbnail(picture), 0);
  const fit = fitOf(core);
  expectRect(shownAt(core.box(0), fit), whole);
  expectRect(core.pictureRect(0), {
    x: fit.x + share.x * fit.width,
    y: fit.y + share.y * fit.height,
    width: share.width * fit.width,
    height: share.height * fit.height,
  });
});

describe.each<[string, number, number]>([
  ['the screen React laid it out for', 390, 844],
  ['a screen that turned since', 844, 390],
])('on %s', (_, width, height) => {
  it.each<[string, Rect, Rect, CoreOptions]>([
    ['has the shape of its thumbnail', WIDE, WIDE, {}],
    ['is cut by its thumbnail', WIDE, MIDDLE, {}],
    ['is wider than its thumbnail', BOX, BOX, { sizes: [[3000, 2000]] }],
    ['is taller than its thumbnail', BOX, BOX, { sizes: [[2000, 3000]] }],
    [
      'has a crop as its thumbnail that is cut again',
      WIDE,
      MIDDLE,
      { sizes: [[3000, 2000]] },
    ],
    ['has a thumbnail with bars', BARS, BOX, { sizes: [[3000, 2000]] }],
    ['has no size', BOX, BOX, { sizes: [[0, 0]] }],
    [
      'has no size and is cut by its thumbnail',
      WIDE,
      MIDDLE,
      { sizes: [[0, 0]] },
    ],
    ['is a custom page', BOX, BOX, { fills: [0] }],
  ])(
    'has the picture right over the thumbnail when a flight starts and when it lands, for a photo that %s',
    (__, picture, visible, options) => {
      const core = makeCore(options);
      core.setViewport(width, height);
      const expectOver = () => {
        const box = core.box(0);
        expect(box.scaleX).toBeCloseTo(box.scaleY, 4);
        expectRect(pictureAt(core), picture);
        expectRect(shownAt(box, box.bounds), visible);
        expect(box.cornerRadius * box.scaleX).toBeCloseTo(12, 3);
      };
      core.openFrom(thumbnail(picture, visible), 0);
      expectOver();
      core.touches.settle();
      core.closeInto(thumbnail(picture, visible));
      core.touches.settle();
      expect(core.eventsOf(EventType.Closed)).toHaveLength(1);
      expectOver();
    }
  );
});

it('keeps the shape of the thumbnail through commits until the size is known', () => {
  const core = makeCore({ sizes: [[0, 0]] });
  core.openFrom(thumbnail(SQUARE), 0);
  core.touches.settle();
  core.sync(5, ALL);
  expect(fitOf(core)).toEqual(SQUARE_FIT);
  expect(core.pictureRect(0)).toEqual(SQUARE_FIT);
  core.sync(5, ALL, { sizes: { 0: [4000, 3000] } });
  expect(fitOf(core)).toEqual(FIT);
  const crop = { x: 48.75, y: 275.75, width: 292.5, height: 292.5 };
  expect(core.pictureRect(0)).toEqual(crop);
});

it('moves the picture with its photo when photos are added before it in the opening', () => {
  const sizes: Array<[number, number]> = [];
  sizes[2] = [0, 0];
  sizes[800] = [0, 0];
  const core = makeCore({ index: 2, sizes });
  core.openFrom(thumbnail(SQUARE), 0);
  core.touches.advance(100);
  const before = core.box(2);
  core.edit(8, pagesOf({ 900: 2, 101: 4, 102: 5, 103: 6 }));
  expect(core.box(5)).toEqual({ ...before, index: 5 });
  expect(core.pictureRect(5)).toEqual(SQUARE_FIT);
  expect(core.pictureRect(2)).toEqual(NOWHERE);
  expect(fitOf(core, 2)).toEqual(PAGE);
});

it('has no picture for a page that was unmounted and is mounted again', () => {
  const core = makeCore({ sizes: [[0, 0]] });
  core.setPicture(0, SQUARE);
  core.sync(5, pagesOf({ 101: 1 }));
  expect(core.pictureRect(0)).toEqual(NOWHERE);
  core.sync(5, ALL);
  expect(core.pictureRect(0)).toEqual(NOWHERE);
  expect(fitOf(core)).toEqual(PAGE);
});

it('takes no picture for a page that is not mounted', () => {
  const core = makeCore({ sizes: [[0, 0]], mounted: [1] });
  core.setPicture(0, SQUARE);
  expect(fitOf(core)).toEqual(PAGE);
  core.sync(5, ALL);
  expect(core.pictureRect(0)).toEqual(NOWHERE);
  expect(fitOf(core)).toEqual(PAGE);
});

describe('a page that shows its picture without a flight', () => {
  it.each<[string, [number, number], Rect]>([
    ['the shape of the picture while it has no size', [0, 0], SQUARE_FIT],
    [
      'its own shape, with the picture in the middle',
      [4000, 3000],
      { x: 48.75, y: 275.75, width: 292.5, height: 292.5 },
    ],
  ])('has %s', (_, size, rect) => {
    const core = makeCore({ index: 1, sizes: [size] });
    core.setPicture(0, SQUARE);
    expect(core.pictureRect(0)).toEqual(rect);
    expect(core.pictureRect(1)).toEqual(NOWHERE);
  });

  it('does not move when it takes the picture', () => {
    const core = makeCore({ sizes: [[0, 0]] });
    core.setPicture(0, SQUARE);
    const box = core.box(0);
    expect(box).toMatchObject({ scaleX: 1, scaleY: 1, clips: false });
    expect(shownAt(box, PAGE)).toEqual(PAGE);
  });

  it('has the last picture, and none after one without an area', () => {
    const core = makeCore({ sizes: [[0, 0]] });
    core.setPicture(0, WIDE);
    core.setPicture(0, SQUARE);
    core.sync(5, ALL);
    expect(core.pictureRect(0)).toEqual(SQUARE_FIT);
    core.setPicture(0, NOWHERE);
    expect(core.pictureRect(0)).toEqual(NOWHERE);
    expect(fitOf(core)).toEqual(PAGE);
  });
});

it.each<[string, number, boolean]>([
  ['0.9 percent wider is the same', 1.009, true],
  ['0.9 percent taller is the same', 1 / 1.009, true],
  ['1.1 percent wider is another one', 1.011, false],
  ['1.1 percent taller is another one', 1 / 1.011, false],
])('says that a shape %s', (_, times, same) => {
  const core = makeCore({ sizes: [[3000 * times, 3000]] });
  core.openFrom(thumbnail(BOX), 0);
  const { width, height } = core.pictureRect(0);
  const fit = fitOf(core);
  expect(width === fit.width && height === fit.height).toBe(same);
  const whole = shownAt(core.box(0), fit);
  const covers = (a: number, b: number) => Math.abs(a - b) < 0.9;
  expect(covers(whole.width, 90) && covers(whole.height, 90)).toBe(same);
});

it.each([
  [4000, 0],
  [0, 3000],
  [-4000, 3000],
  [Number.NaN, 3000],
  [4000, Infinity],
])('takes a photo of %d x %d for one of unknown size', (width, height) => {
  const core = makeCore({ sizes: [[width, height]] });
  core.openFrom(thumbnail(SQUARE), 0);
  expect(fitOf(core)).toEqual(SQUARE_FIT);
});

it.each<[string, Rect, Rect, [number, number], Rect]>([
  ['its view cuts it', { ...BOX, x: -2.5, width: 135 }, BOX, [3000, 2000], BOX],
  ['its view cuts a crop', WIDE, MIDDLE, [3000, 2000], MIDDLE],
  ['it has bars', BARS, BOX, [3000, 2000], BOX],
  ['a crop has bars', BARS, BOX, [4000, 3000], BARS],
])(
  'shows no more of the photo than the thumbnail when %s',
  (_, picture, visible, size, shows) => {
    const core = makeCore({ sizes: [size] });
    core.openFrom(thumbnail(picture, visible), 0);
    const box = core.box(0);
    expectRect(shownAt(box, box.bounds), shows);
  }
);

it.each<[string, Thumbnail]>([
  ['a picture without a width', thumbnail({ ...BOX, width: 0 }, BOX)],
  ['a picture without a height', thumbnail({ ...BOX, height: 0 }, BOX)],
  ['a picture at no number', thumbnail({ ...BOX, x: Number.NaN }, BOX)],
  ['a picture without an end', thumbnail({ ...BOX, height: Infinity }, BOX)],
  ['a view without a width', thumbnail(BOX, { ...BOX, width: 0 })],
  ['a view without a height', thumbnail(BOX, { ...BOX, height: 0 })],
  ['a view at no number', thumbnail(BOX, { ...BOX, y: Number.NaN })],
  ['a view without an end', thumbnail(BOX, { ...BOX, width: Infinity })],
  ['a view beside the picture', thumbnail(BOX, { ...BOX, x: 110 })],
  ['corners at no number', { ...thumbnail(BOX), cornerRadius: Number.NaN }],
])('opens and closes as without a thumbnail for %s', (_, none) => {
  const seen = (move: (core: TestCore) => void) => {
    const core = makeCore({ sizes: [[0, 0]] });
    core.setPicture(0, WIDE);
    move(core);
    return [core.frame(), core.pictureRect(0), fitOf(core)];
  };
  expect(seen((core) => core.openFrom(none, 0))).toEqual(
    seen(({ engine }) => engine.openWithoutTrigger(0))
  );
  const closing = (target: Thumbnail | null) =>
    seen((core) => {
      core.closeInto(target);
      core.touches.advance(100);
    });
  expect(closing(none)).toEqual(closing(null));
});

describe('has only finite numbers', () => {
  const sizesOf = (sides: number[]) =>
    sides.flatMap((width) => sides.map((height) => ({ width, height })));
  const isFinite = (core: TestCore) =>
    numbersOf([core.frame(), core.pictureRect(0)]).every(Number.isFinite);

  it('for every size of a photo and its thumbnail', () => {
    const core = makeCore();
    const sizes = sizesOf([1e-30, 1, 90, 1e30]);
    const wrong: unknown[] = [];
    for (const picture of sizes) {
      for (const { width, height } of sizes) {
        core.sync(5, ALL, { sizes: { 0: [width, height] } });
        core.openFrom(thumbnail({ ...BOX, ...picture }), 0);
        if (!isFinite(core)) wrong.push([picture, width, height]);
      }
    }
    expect(wrong).toEqual([]);
  });

  /** Far longer or wider than a photo. The last two have a fit rect with a side of 0. */
  const LATE = [
    ...sizesOf([1e-3, 90, 1e5]),
    { width: 1e-30, height: 1e30 },
    { width: 1e30, height: 1e-30 },
  ];
  const settled = (core: TestCore) => {
    core.touches.settle();
    return core;
  };
  it.each<[string, (core: TestCore) => void]>([
    ['that opens', (core) => core.touches.advance(50)],
    ['at rest', settled],
    ['that is zoomed', (core) => settled(core).zoomTo(3)],
    [
      'under two fingers',
      (core) =>
        settled(core).touches.pinch([195, 422], 100, 300, 100, {
          release: false,
        }),
    ],
    [
      'that closes',
      (core) => {
        settled(core).closeInto(thumbnail(BOX));
        core.touches.advance(50);
      },
    ],
  ])('for every size that comes to a photo %s', (_, move) => {
    const wrong: unknown[] = [];
    for (const first of LATE) {
      for (const { width, height } of LATE) {
        // The first size is the one of the picture, or one that React corrects.
        for (const known of [
          [0, 0],
          [first.width, first.height],
        ] as Array<[number, number]>) {
          const core = makeCore({ sizes: [known] });
          core.openFrom(thumbnail({ ...BOX, ...first }), 0);
          move(core);
          core.sync(5, ALL, { sizes: { 0: [width, height] } });
          const finite = [isFinite(core)];
          core.touches.advance(50);
          finite.push(isFinite(core));
          if (finite.includes(false)) wrong.push([known, first, width, height]);
        }
      }
      freeEngines();
    }
    expect(wrong).toEqual([]);
  });
});

it('closes a photo without a size into a thumbnail it did not open from', () => {
  const core = makeCore({
    sizes: [
      [4000, 3000],
      [0, 0],
    ],
  });
  core.engine.command(Command.Next, 0, 0);
  core.touches.settle();
  core.touches.drag([195, 300], [215, 540], 200, { holdMs: 100 });
  expect(core.eventsOf(EventType.CloseRequested)).toHaveLength(1);
  const before = shownAt(core.box(1), PAGE);
  core.viewer.setCloseTarget(thumbnail(SQUARE));
  expectRect(shownAt(core.box(1), PAGE), before);
  core.touches.settle();
  const box = core.box(1);
  expect(box.scaleX).toBeCloseTo(box.scaleY, 5);
  expectRect(pictureAt(core, 1), SQUARE);
  expectRect(shownAt(box, box.bounds), SQUARE);
});

it('takes a close target only between the request and the next frame', () => {
  const core = makeCore({ sizes: [[0, 0]] });
  const expectUntouched = () => {
    core.viewer.setCloseTarget(thumbnail(SQUARE));
    expect(fitOf(core)).toEqual(PAGE);
    expect(core.pictureRect(0)).toEqual(NOWHERE);
  };
  expectUntouched();
  core.engine.command(Command.Close, 0, 0);
  core.touches.advance(50);
  expectUntouched();
  core.touches.settle();
  expectUntouched();
});

it('takes the last close target, also when that is none', () => {
  const closing = (...targets: Array<Thumbnail | null>) => {
    const core = makeCore();
    core.engine.command(Command.Close, 0, 0);
    targets.forEach((target) => core.viewer.setCloseTarget(target));
    core.touches.advance(100);
    return core.frame();
  };
  const [first, last] = [thumbnail(BOX), thumbnail(SQUARE)];
  expect(closing(first, last)).toEqual(closing(last));
  expect(closing(first, null)).toEqual(closing(null));
});

describe('a custom page', () => {
  it('opens like a card, with nothing that pops in at the end', () => {
    const core = makeCore({ fills: [0] });
    core.openFrom(thumbnail(SQUARE), 0);
    let last = seenAt(core);
    expectRect(last, SQUARE);
    while (core.box(0).clips) {
      last = seenAt(core);
      core.touches.advance(1000 / 120);
    }
    for (const side of ['x', 'y', 'width', 'height'] as const) {
      expect(Math.abs(last[side] - PAGE[side])).toBeLessThan(1);
    }
    expect(seenAt(core)).toEqual(PAGE);
  });

  it('fills the page whatever size it has besides', () => {
    const core = makeCore({ mounted: [] });
    const page = { id: 100, index: 0, zoomable: false, contentFrame: PAGE };
    const content = { width: 4000, height: 3000 };
    const commit = {
      revision: 1,
      listRevision: 1,
      itemCount: 5,
      focusIndex: 0,
      jumpRevision: 0,
      jumpAnimated: false,
    };
    core.viewer.syncPages(commit, [{ ...page, content, fillsPage: true }], 0);
    expect(fitOf(core)).toEqual(PAGE);
    expect(core.box(0)).toMatchObject({ bounds: PAGE, scaleX: 1, scaleY: 1 });
    core.setViewport(844, 390);
    expect(core.box(0)).toMatchObject({ scaleX: 1, scaleY: 1 });
  });

  it('is not squashed when the screen turns', () => {
    const core = makeCore({ fills: [0] });
    core.openFrom(thumbnail(SQUARE), 0);
    core.touches.settle();
    core.setViewport(844, 390);
    expect(core.box(0)).toMatchObject({ scaleX: 1, scaleY: 1 });
    core.sync(5, ALL);
    const turned = { x: 0, y: 0, width: 844, height: 390 };
    expect(core.box(0)).toMatchObject({ bounds: turned, scaleX: 1, scaleY: 1 });
    expectRect(core.pictureRect(0), { x: 227, y: 0, width: 390, height: 390 });
  });
});

describe('the size of a photo that comes late', () => {
  type Give = (core: TestCore, width: number, height: number) => void;
  const react: Give = (core, width, height) =>
    core.sync(5, ALL, { sizes: { 0: [width, height] } });
  const shell: Give = (core, width, height) =>
    core.setDrawn(0, { width, height });
  const NO_SIZE = { width: 0, height: 0 };

  const MIDDLE_OF_SCREEN: [number, number] = [195, 422];
  const TALL_FIT: Rect = { x: 0, y: 162, width: 390, height: 520 };

  /** The open viewer with a photo that has no size, only a square thumbnail. */
  const opened = () => {
    const core = makeCore({ sizes: [[0, 0]] });
    core.openFrom(thumbnail(SQUARE), 0);
    core.touches.settle();
    core.touches.events.length = 0;
    return core;
  };

  /** Zooms in with a double tap and waits until that is over. */
  const zoomAt = ({ touches }: TestCore, point: [number, number]) => {
    touches.doubleTap(point);
    touches.settle();
  };

  /** What a person does with a photo at fit. */
  const zooms: Array<[string, (core: TestCore) => void]> = [
    ['zoomed', (core) => core.zoomTo(2)],
    ['zoomed at its left', (core) => zoomAt(core, [60, 380])],
    [
      'zoomed as far as it goes',
      ({ touches }) => {
        touches.pinch(MIDDLE_OF_SCREEN, 40, 380, 200);
        touches.settle();
      },
    ],
    [
      'zoomed at its edges',
      (core) => {
        core.zoomTo(3);
        core.touches.drag([100, 200], [380, 800], 200, { holdMs: 100 });
        core.touches.settle();
      },
    ],
    [
      'during a double tap',
      ({ touches }) => {
        touches.doubleTap([60, 380]);
        touches.advance(60);
      },
    ],
    [
      'during a double tap that zooms out',
      (core) => {
        zoomAt(core, [60, 380]);
        core.touches.doubleTap([300, 500]);
        core.touches.advance(50);
      },
    ],
  ];

  /** The scale of the photo from frame to frame, from the first one that moves it to the first one at fit. */
  const scalesOf = (frames: ShellFrame[]) => {
    const scales = frames.map((frame) => frame.scale);
    const start = scales.findIndex((scale) => scale !== scales[0]);
    return scales.slice(start, scales.indexOf(1) + 1);
  };

  const expectAtFit = (core: TestCore) => {
    const box = core.box(0);
    expect(box).toMatchObject({ scaleX: 1, scaleY: 1, clips: false });
    expectRect(box.bounds, fitOf(core));
  };

  /** Compares two runs to a thousandth of a point, because React's layout has rounding of its own. */
  const expectSameFrames = (frames: ShellFrame[], others: ShellFrame[]) => {
    expect(frames).toHaveLength(others.length);
    const [a, b] = [numbersOf(frames), numbersOf(others)];
    const off = a.reduce(
      (most, n, i) => Math.max(most, Math.abs(n - b[i]!)),
      0
    );
    expect(off).toBeLessThan(0.001);
  };

  /** Where all of a photo shows in the middle of a frame for another shape. */
  const inside = (frame: Rect, { width, height }: Rect): Rect => {
    const scale = Math.min(frame.width / width, frame.height / height);
    return {
      x: frame.x + (frame.width - width * scale) / 2,
      y: frame.y + (frame.height - height * scale) / 2,
      width: width * scale,
      height: height * scale,
    };
  };

  /** Lets the size come and expects the picture to stay where it is. In a flight nothing beside it shows yet. */
  const giveInPlace = (core: TestCore, give: () => void, flies = false) => {
    const [picture, seen] = [pictureAt(core), seenAt(core)];
    const fit = fitOf(core);
    give();
    expect(fitOf(core)).not.toEqual(fit);
    expectRect(pictureAt(core), picture);
    if (flies) expectRect(seenAt(core), seen);
    const { scaleX, scaleY } = core.box(0);
    expect(scaleX).toBeCloseTo(scaleY, 4);
  };

  describe.each<[string, Give]>([
    ['React gives it', react],
    ['a shell finds it', shell],
  ])('when %s', (_, give) => {
    describe.each<[string, number, number]>([
      ['wider', 4000, 3000],
      ['taller', 3000, 4000],
    ])('for a photo %s than its thumbnail', (shape, width, height) => {
      const size = (core: TestCore) => () => give(core, width, height);

      it('keeps the picture in place in the opening', () => {
        const core = makeCore({ sizes: [[0, 0]] });
        core.openFrom(thumbnail(SQUARE), 0);
        core.touches.advance(100);
        giveInPlace(core, size(core), true);
        core.touches.settle();
        expect(core.touches.events.map((event) => event.type)).toEqual([
          EventType.Opened,
        ]);
        expectAtFit(core);
      });

      it.each([0, 100])(
        'keeps the picture in place %d ms after the close, which lands on the thumbnail',
        (ms) => {
          const core = opened();
          core.closeInto(thumbnail(SQUARE));
          core.touches.advance(ms);
          giveInPlace(core, size(core), ms > 0);
          core.touches.settle();
          expect(core.eventsOf(EventType.Closed)).toHaveLength(1);
          expectRect(pictureAt(core), SQUARE);
          expectRect(seenAt(core), SQUARE);
        }
      );

      it('keeps the picture in place at rest, and then the photo goes to fit', () => {
        const core = opened();
        giveInPlace(core, size(core));
        const frames = play(core);
        expectAtFit(core);
        expect(frames.every((frame) => frame.chromeOpacity === 1)).toBe(true);
        const settled = core.eventsOf(EventType.ZoomSettled);
        expect(settled.map((event) => event.value)).toEqual(
          shape === 'wider' ? [1] : []
        );
      });

      it('keeps the picture in place while it fades in under Reduce Motion', () => {
        const core = makeCore({ sizes: [[0, 0]] });
        core.engine.setReduceMotion(true);
        core.openFrom(thumbnail(SQUARE), 0);
        core.touches.advance(100);
        const fades = core.frame();
        const { contentOpacity, backdropOpacity, chromeOpacity } = fades;
        for (const opacity of [contentOpacity, backdropOpacity, chromeOpacity])
          expect(opacity).toBeCloseTo(0.5, 1);
        giveInPlace(core, size(core));
        expect(core.frame()).toMatchObject({
          contentOpacity,
          backdropOpacity,
          chromeOpacity,
        });
        const chrome = play(core).map((frame) => frame.chromeOpacity);
        expect(chrome).toEqual([...chrome].sort((a, b) => a - b));
        expect(core.eventsOf(EventType.Opened)).toHaveLength(1);
        expectAtFit(core);
      });

      it('keeps the picture in place while it fades out under Reduce Motion', () => {
        const core = opened();
        core.engine.setReduceMotion(true);
        core.closeInto(thumbnail(SQUARE));
        core.touches.advance(100);
        giveInPlace(core, size(core));
        const place = pictureAt(core);
        core.touches.settle();
        expectRect(pictureAt(core), place);
        expect(core.frame().contentOpacity).toBe(0);
      });

      it.each<[string, [number, number], [number, number]]>([
        ['a swipe', [250, 422], [180, 422]],
        ['a close drag', [195, 322], [215, 392]],
      ])('keeps the picture under the finger in %s', (__, from, to) => {
        const core = opened();
        core.touches.drag(from, to, 200, { release: false });
        const { pageX } = core.box(0);
        giveInPlace(core, size(core));
        expect(core.box(0).pageX).toBe(pageX);
        core.touches.release();
        core.touches.settle();
        expectAtFit(core);
      });
    });

    describe.each<[string, number, number]>([
      ['wider', 4000, 3000],
      ['taller', 3000, 4000],
    ])('for a zoomed photo %s than its thumbnail', (__, width, height) => {
      /** Two fingers this far apart, beside the middle of the screen. */
      const spread = (core: TestCore, distance: number) =>
        core.touches.move([
          [1, [120 - distance / 2, 400]],
          [2, [120 + distance / 2, 400]],
        ]);

      it.each<[string, (core: TestCore) => void]>([
        ['that rests', (core) => core.zoomTo(2)],
        ['at its left', (core) => zoomAt(core, [60, 380])],
        [
          'on its way in',
          ({ touches }) => {
            touches.doubleTap([60, 380]);
            touches.advance(60);
          },
        ],
      ])('keeps the picture in place %s', (___, move) => {
        const [core, alone] = [opened(), opened()];
        move(core);
        move(alone);
        const { chromeOpacity } = core.frame();
        giveInPlace(core, () => give(core, width, height));
        expect(core.frame().chromeOpacity).toBe(chromeOpacity);
        core.touches.settle();
        alone.touches.settle();
        expectRect(pictureAt(core), pictureAt(alone));
      });

      it('lets a double tap go on with its speed', () => {
        const [core, alone] = [opened(), opened()];
        for (const { touches } of [core, alone]) {
          touches.doubleTap([60, 380]);
          touches.advance(60);
        }
        give(core, width, height);
        for (let i = 0; i < 40; i++) {
          core.touches.advance(FRAME);
          alone.touches.advance(FRAME);
          // The last quarter of a point goes at once, and not always in the same frame.
          expect(moved(pictureAt(alone), pictureAt(core))).toBeLessThan(0.25);
        }
      });

      it('keeps the picture under two fingers that go on', () => {
        const core = opened();
        core.touches.down(1, [70, 400]);
        core.touches.down(2, [170, 400]);
        spread(core, 124);
        giveInPlace(core, () => give(core, width, height));
        expect(core.eventsOf(EventType.ZoomSettled)).toHaveLength(0);
        spread(core, 124);
        const { x, y, width: side } = pictureAt(core);
        expect(side).toBeCloseTo(390, 2);
        spread(core, 248);
        const twice = pictureAt(core);
        expect(twice.width).toBeCloseTo(2 * side, 2);
        expect(twice.x - 120).toBeCloseTo(2 * (x - 120), 2);
        expect(twice.y - 400).toBeCloseTo(2 * (y - 400), 2);
      });
    });

    it.each<[string, boolean]>([
      ['a double tap that zooms out as far', false],
      ['a double tap under Reduce Motion', true],
    ])('goes to fit in the same frames as %s', (__, reduceMotion) => {
      const core = opened();
      core.engine.setReduceMotion(reduceMotion);
      core.touches.now += 10_000;
      give(core, 4000, 3000);
      const tap = makeCore();
      tap.engine.setReduceMotion(reduceMotion);
      const zoom = { doubleTapScale: 4 / 3, doubleTapFillRatio: 1e9 };
      tap.engine.setConfig(zoom);
      tap.touches.doubleTap(MIDDLE_OF_SCREEN);
      tap.touches.settle();
      tap.touches.doubleTap(MIDDLE_OF_SCREEN);
      tap.touches.now += FRAME;
      const expected = scalesOf(play(tap));
      const scales = scalesOf(play(core));
      expect(scales).toHaveLength(expected.length);
      expect(scales.length).toBeGreaterThan(40);
      scales.forEach((scale, i) => expect(scale).toBeCloseTo(expected[i]!, 5));
    });

    it('goes to fit also when the photo cannot be zoomed', () => {
      const core = opened();
      give(core, 4000, 3000);
      core.engine.setItemZoomable(0, false);
      expect(core.frame().scale).toBeCloseTo(4 / 3, 5);
      core.touches.advance(50);
      core.engine.setItemZoomable(0, false);
      expect(core.frame().scale).toBeGreaterThan(1.1);
      core.touches.settle();
      expectAtFit(core);
    });
  });

  describe.each<[string, Give]>([
    ['React gives it', react],
    ['a shell finds it', shell],
  ])('with fingers on the photo, when %s', (_, give) => {
    describe.each([
      [4000, 3000],
      [3000, 4000],
      [1920, 1080],
    ])('as %dx%d', (width, height) => {
      /** How far a close has come, with the scale and the middle of the photo. */
      const closeOf = (core: TestCore) => {
        const frame = core.frame();
        const { backdropOpacity, dismissProgress, chromeOpacity, scale } =
          frame;
        const photo = shownAt(core.box(0), fitOf(core));
        const x = photo.x + photo.width / 2;
        const y = photo.y + photo.height / 2;
        return { backdropOpacity, dismissProgress, chromeOpacity, scale, x, y };
      };

      it.each<[string, number, number, number, number[]]>([
        ['past the close point', 100, 800, 1, [4, 8]],
        ['that shrinks it fast', 180, 40, 0, [4, 8]],
        ['that shrinks it fast and lets go at once', 180, 40, 0, []],
      ])(
        'goes on with a pinch %s, which closes the viewer',
        (__, distance, ms, passed, further) => {
          const core = opened();
          const pan: [number, number] = [30, -40];
          const { touches } = core;
          touches.pinch(MIDDLE_OF_SCREEN, 200, distance, ms, {
            release: false,
            pan,
          });
          const before = closeOf(core);
          expect(before.dismissProgress).toBeGreaterThan(0.3);
          give(core, width, height);
          const after = closeOf(core);
          for (const key of Object.keys(before) as Array<keyof typeof before>) {
            expect(after[key]).toBeCloseTo(before[key], 4);
          }
          for (const by of further) {
            const half = (distance - by) / 2;
            touches.now += FRAME;
            touches.move([
              [1, [225 - half, 382]],
              [2, [225 + half, 382]],
            ]);
          }
          touches.release();
          expect(core.eventsOf(EventType.CloseThreshold)).toHaveLength(passed);
          expect(core.eventsOf(EventType.CloseRequested)).toEqual([
            expect.objectContaining({ reason: CloseReason.Pinch }),
          ]);
          core.viewer.setCloseTarget(thumbnail(SQUARE));
          touches.settle();
          expectRect(pictureAt(core), SQUARE);
          expectRect(seenAt(core), SQUARE);
        }
      );

      it.each<[string, number, number, (core: TestCore) => void]>([
        ['the pinch ends', 100, 800, (core) => core.touches.release()],
        ['a fast pinch ends', 180, 40, (core) => core.touches.release()],
        [
          'a button closes the viewer under it',
          180,
          800,
          (core) => core.engine.command(Command.Close, 0, secondsOf(core)),
        ],
      ])(
        'closes from where the photo is when it comes right after %s',
        (__, distance, ms, close) => {
          /** The first frame of the close. */
          const closing = (comes: boolean) => {
            const core = opened();
            const pan: [number, number] = [30, -40];
            const held = { release: false, pan };
            core.touches.pinch(MIDDLE_OF_SCREEN, 200, distance, ms, held);
            close(core);
            if (comes) give(core, width, height);
            core.viewer.setCloseTarget(thumbnail(SQUARE));
            core.touches.advance(FRAME);
            expect(core.frame().transitionPhase).toBe(TransitionPhase.Closing);
            return core;
          };
          const without = closeOf(closing(false));
          expect(without.backdropOpacity).toBeLessThan(0.8);
          const core = closing(true);
          const first = closeOf(core);
          for (const key of Object.keys(first) as Array<keyof typeof first>) {
            expect(first[key]).toBeCloseTo(without[key], 4);
          }
          core.touches.advance(100);
          expect(core.frame().dismissProgress).toBe(first.dismissProgress);
          core.touches.settle();
          expectRect(pictureAt(core), SQUARE);
          expectRect(seenAt(core), SQUARE);
        }
      );

      it('goes on to fit when the strip leaves it and the viewer closes', () => {
        const core = opened();
        core.touches.pinch(MIDDLE_OF_SCREEN, 200, 170, 400);
        core.engine.command(Command.Next, 0, secondsOf(core));
        core.touches.advance(20);
        expect(core.box(0).scaleX).toBeLessThan(0.95);
        core.engine.command(Command.Close, 0, secondsOf(core));
        give(core, width, height);
        const way = () => Math.abs(core.box(0).scaleX - 1);
        const before = way();
        core.touches.advance(120);
        expect(way()).toBeLessThan(before / 2);
      });

      it.each<[string, (core: TestCore) => void]>([
        [
          'two fingers that pinch it a little below fit',
          ({ touches }) =>
            touches.pinch(MIDDLE_OF_SCREEN, 200, 190, 400, { release: false }),
        ],
        [
          'two fingers that shrank it fast and now rest',
          ({ touches }) => {
            const held = { release: false };
            touches.pinch(MIDDLE_OF_SCREEN, 200, 180, 40, held);
            touches.advance(200);
          },
        ],
        [
          'one finger that zooms it far below fit',
          ({ touches }) => {
            touches.tap(MIDDLE_OF_SCREEN);
            touches.advance(60);
            const held = { release: false };
            touches.drag(MIDDLE_OF_SCREEN, [195, 342], 300, held);
          },
        ],
        [
          'two fingers that only rest',
          ({ touches }) => {
            touches.down(1, [120, 400]);
            touches.down(2, [270, 440]);
            touches.advance(100);
          },
        ],
      ])('keeps the picture in place under %s', (__, hold) => {
        const core = opened();
        hold(core);
        const before = pictureAt(core);
        give(core, width, height);
        expect(moved(before, pictureAt(core))).toBeLessThan(0.02);
      });

      it('goes to fit under a finger that rests on a photo at fit', () => {
        const core = opened();
        core.touches.down(1, MIDDLE_OF_SCREEN);
        core.touches.advance(100);
        give(core, width, height);
        core.touches.advance(1000);
        expectAtFit(core);
      });
    });
  });

  describe('while the photo goes to fit', () => {
    /** On its way for 50 ms, as large as 1.2 times its fit. */
    const going = () => {
      const core = opened();
      react(core, 4000, 3000);
      core.touches.advance(60);
      expect(core.frame().scale).toBeGreaterThan(1.15);
      expect(core.frame().scale).toBeLessThan(1.3);
      return core;
    };

    it('goes on under a finger that does nothing', () => {
      const alone = going();
      const core = going();
      core.touches.down(1, MIDDLE_OF_SCREEN);
      for (let i = 0; i < 60; i++) {
        alone.touches.advance(FRAME);
        core.touches.advance(FRAME);
        expect(core.frame().scale).toBe(alone.frame().scale);
      }
      expectAtFit(core);
    });

    it('takes a tap like any other', () => {
      const core = going();
      core.touches.tap(MIDDLE_OF_SCREEN);
      core.touches.advance(1000);
      expect(core.eventsOf(EventType.SingleTap)).toHaveLength(1);
      expect(core.frame().chromeOpacity).toBe(0);
      expectAtFit(core);
    });

    it('zooms in with a double tap', () => {
      const core = going();
      core.touches.doubleTap(MIDDLE_OF_SCREEN);
      core.touches.settle();
      const { doubleTapScale } = core.engine.fitInfo(0);
      expect(core.frame().scale).toBeCloseTo(doubleTapScale, 4);
    });

    it('turns the page with a swipe, and stays at fit after a short one', () => {
      const core = going();
      core.touches.drag([250, 422], [220, 422], 60, { holdMs: 100 });
      core.touches.settle();
      expect(core.frame()).toMatchObject({ currentIndex: 0, scale: 1 });
      const next = going();
      next.touches.drag([300, 422], [100, 422], 100);
      next.touches.settle();
      expect(next.frame().currentIndex).toBe(1);
    });

    it('closes with a swipe down', () => {
      const core = going();
      core.touches.drag([195, 300], [195, 540], 100, { holdMs: 100 });
      const [request] = core.eventsOf(EventType.CloseRequested);
      expect(request).toMatchObject({ reason: CloseReason.Swipe });
    });

    it('goes on from its size with a pinch, which hides the chrome', () => {
      const core = going();
      const { scale } = core.frame();
      core.touches.down(1, [145, 422]);
      core.touches.down(2, [245, 422]);
      core.touches.move([
        [1, [133, 422]],
        [2, [257, 422]],
      ]);
      expect(core.frame().claim).toBe(Claim.Claimed);
      expect(core.frame().scale).toBeCloseTo(scale, 5);
      core.touches.advance(300);
      expect(core.frame().scale).toBeCloseTo(scale, 5);
      expect(core.frame().chromeOpacity).toBe(0);
    });
  });

  it('does not undo a zoom that has just begun', () => {
    const core = opened();
    core.touches.doubleTap(MIDDLE_OF_SCREEN);
    core.touches.advance(5);
    expect(core.frame().scale).toBeLessThan(1.01);
    react(core, 4000, 3000);
    core.touches.settle();
    expect(core.frame().scale).toBeGreaterThan(2);
  });

  it('changes a photo at once that had a size of its own before', () => {
    const core = makeCore({ sizes: [[3000, 4000]] });
    core.openFrom(thumbnail(SQUARE), 0);
    core.touches.settle();
    react(core, 4000, 3000);
    expect(core.frame()).toMatchObject({ scale: 1, needsFrame: false });
  });

  describe('that React corrects', () => {
    describe.each<[string, [number, number], [number, number]]>([
      ['wide', [4000, 3000], [3000, 4000]],
      ['tall', [3000, 4000], [4000, 3000]],
      ['square', [1000, 1000], [4000, 3000]],
    ])('from a %s one', (_, wrong, real) => {
      /** The open viewer with a photo that has drawn in the layout of the wrong size. */
      const drawn = () => {
        const core = makeCore({ sizes: [wrong] });
        core.openFrom(thumbnail(SQUARE), 0);
        core.touches.settle();
        core.setDrawn(0, { width: real[0], height: real[1] });
        core.touches.events.length = 0;
        return core;
      };
      const correct = (core: TestCore) => react(core, ...real);

      it.each<[string, (core: TestCore) => void]>([
        ...zooms,
        [
          'under two fingers',
          ({ touches }) =>
            touches.pinch([120, 400], 100, 220, 150, { release: false }),
        ],
        [
          'in the opening',
          (core) => {
            core.openFrom(thumbnail(SQUARE), core.touches.now / 1000);
            core.touches.advance(100);
          },
        ],
        [
          'in the close',
          (core) => {
            core.closeInto(thumbnail(SQUARE));
            core.touches.advance(100);
          },
        ],
      ])('does not move the photo %s', (__, move) => {
        const core = drawn();
        move(core);
        const frame = fitOf(core);
        const fit = fitOf(makeCore({ sizes: [real] }));
        const before = shownAt(core.box(0), inside(frame, fit));
        correct(core);
        expectRect(shownAt(core.box(0), fit), before);
      });

      it('takes its place at once at rest', () => {
        const core = drawn();
        correct(core);
        expect(core.frame()).toMatchObject({ scale: 1, needsFrame: false });
        expectAtFit(core);
        expect(core.eventsOf(EventType.ZoomSettled)).toHaveLength(0);
      });

      it('still lands on the thumbnail', () => {
        const core = drawn();
        core.closeInto(thumbnail(SQUARE));
        core.touches.advance(100);
        correct(core);
        core.touches.settle();
        expectRect(pictureAt(core), SQUARE);
        expectRect(seenAt(core), SQUARE);
      });
    });

    it('puts a photo at fit that is smaller than fit now, and says that it is not zoomed', () => {
      const core = makeCore();
      core.zoomTo(1.5);
      core.touches.events.length = 0;
      expect(core.frame().chromeOpacity).toBe(0);
      react(core, 3000, 4000);
      expectAtFit(core);
      core.touches.settle();
      expect(core.frame()).toMatchObject({ scale: 1, chromeOpacity: 1 });
      const settled = core.eventsOf(EventType.ZoomSettled);
      expect(settled.map((event) => event.value)).toEqual([1]);
    });

    it.each<[string, (core: TestCore) => void]>([
      [
        'two fingers that hold it a little larger',
        ({ touches }) =>
          touches.pinch([120, 400], 100, 105, 150, { release: false }),
      ],
      [
        'a finger that moves it',
        (core) => {
          core.zoomTo(1.5);
          const { touches } = core;
          touches.drag([200, 422], [230, 422], 100, { release: false });
        },
      ],
    ])('puts it at fit under %s too, and stays open', (_, hold) => {
      const core = makeCore();
      hold(core);
      react(core, 3000, 4000);
      expect(core.frame().scale).toBe(1);
      expect(core.frame().backdropOpacity).toBe(1);
      core.touches.release();
      core.touches.settle();
      expectAtFit(core);
      expect(core.eventsOf(EventType.CloseRequested)).toHaveLength(0);
    });

    it('waits for a finger that rests on a photo that would stay only a little larger', () => {
      const core = makeCore();
      core.zoomTo(1.8);
      core.touches.events.length = 0;
      core.touches.down(1, MIDDLE_OF_SCREEN);
      react(core, 3000, 4000);
      core.touches.advance(300);
      expect(core.frame().scale).toBeCloseTo(1.8 * 0.5625, 4);
      core.touches.release();
      core.touches.settle();
      expectAtFit(core);
      const settled = core.eventsOf(EventType.ZoomSettled);
      expect(settled.map((event) => event.value)).toEqual([1]);
    });

    it('takes a photo that is at fit now to its place, also under a finger that rests on it', () => {
      const core = makeCore();
      core.zoomTo(1.5);
      core.touches.drag([100, 422], [180, 422], 200, { holdMs: 100 });
      core.touches.settle();
      core.touches.down(1, MIDDLE_OF_SCREEN);
      react(core, 3000, 4000);
      const photo = () => shownAt(core.box(0), TALL_FIT);
      expect(core.frame().scale).toBe(1);
      expect(photo().x).toBeGreaterThan(40);
      core.touches.advance(1000);
      expectRect(photo(), TALL_FIT);
    });

    it('takes a photo to fit that would stay only a little larger', () => {
      const core = makeCore();
      core.zoomTo(1.8);
      core.touches.events.length = 0;
      react(core, 3000, 4000);
      expect(core.frame().scale).toBeCloseTo(1.8 * 0.5625, 4);
      core.touches.settle();
      expectAtFit(core);
      const settled = core.eventsOf(EventType.ZoomSettled);
      expect(settled.map((event) => event.value)).toEqual([1]);
    });

    it('does not take the new size for a pinch that shrinks the photo fast', () => {
      const core = makeCore();
      const { touches } = core;
      touches.pinch(MIDDLE_OF_SCREEN, 100, 180, 200, { release: false });
      react(core, 3000, 4000);
      expect(core.frame().scale).toBeCloseTo(1.8 * 0.5625, 4);
      for (const distance of [179, 178, 177, 176, 175]) {
        touches.now += FRAME;
        touches.move([
          [1, [195 - distance / 2, 422]],
          [2, [195 + distance / 2, 422]],
        ]);
      }
      expect(core.frame().scale).toBeLessThan(1);
      touches.release();
      touches.settle();
      expect(core.eventsOf(EventType.CloseRequested)).toHaveLength(0);
    });

    it('leaves a photo below fit under two fingers as far below it as it was', () => {
      const core = makeCore();
      core.touches.pinch(MIDDLE_OF_SCREEN, 200, 170, 200, { release: false });
      const { scale, backdropOpacity } = core.frame();
      expect(backdropOpacity).toBeLessThan(0.9);
      react(core, 3000, 4000);
      expect(core.frame()).toMatchObject({ scale, backdropOpacity });
      core.touches.release();
      core.touches.settle();
      expectAtFit(core);
      expect(core.eventsOf(EventType.CloseRequested)).toHaveLength(0);
    });

    it('goes on with a double tap that zooms a photo smaller than fit now', () => {
      const core = makeCore();
      core.touches.doubleTap(MIDDLE_OF_SCREEN);
      core.touches.advance(40);
      const { scale } = core.frame();
      react(core, 3000, 4000);
      expect(core.frame().scale).toBeLessThan(1);
      expect(core.frame().scale).toBeCloseTo(scale * 0.5625, 4);
      core.touches.settle();
      expect(core.frame().scale).toBeCloseTo((844 / 292.5) * 0.5625, 4);
    });

    it('takes a photo below fit back to it from where two fingers left it', () => {
      const core = makeCore();
      core.touches.pinch(MIDDLE_OF_SCREEN, 200, 170, 200);
      const { scale } = core.frame();
      expect(scale).toBeLessThan(0.95);
      react(core, 4000, 2900);
      expect(core.frame().scale).toBeCloseTo(scale, 4);
      core.touches.settle();
      expectAtFit(core);
    });
  });

  it('leaves the photo alone that goes out while the one that comes in gets its size', () => {
    const core = makeCore({ index: 1, sizes: [[0, 0]] });
    core.setPicture(0, SQUARE);
    core.engine.command(Command.Previous, 0, 0);
    core.touches.advance(50);
    const before = core.box(1);
    react(core, 4000, 3000);
    expect(core.box(1)).toEqual(before);
    expect(core.box(0)).toMatchObject({ bounds: FIT, scaleX: 1, scaleY: 1 });
  });

  it('takes no double tap that zooms out for a photo that goes to fit', () => {
    const core = makeCore();
    core.touches.doubleTap(MIDDLE_OF_SCREEN);
    core.touches.settle();
    core.touches.doubleTap(MIDDLE_OF_SCREEN);
    core.touches.advance(80);
    const { scale, chromeOpacity } = core.frame();
    expect(scale).toBeGreaterThan(1.2);
    expect(chromeOpacity).toBe(0);
    core.touches.down(1, MIDDLE_OF_SCREEN);
    core.touches.advance(1000);
    core.touches.up(1, MIDDLE_OF_SCREEN);
    core.touches.settle();
    expect(core.frame().scale).toBeCloseTo(scale, 5);
    expect(core.frame().chromeOpacity).toBe(0);
  });

  it('moves nothing when the thumbnail showed all of the photo, rounded to whole pixels', () => {
    const core = makeCore({ sizes: [[0, 0]] });
    core.openFrom(thumbnail({ ...SQUARE, height: 64 }), 0);
    core.touches.settle();
    core.touches.events.length = 0;
    const before = pictureAt(core);
    react(core, 3000, 1998);
    expect(core.frame().needsFrame).toBe(false);
    const after = pictureAt(core);
    for (const side of ['x', 'y', 'width', 'height'] as const) {
      expect(Math.abs(after[side] - before[side])).toBeLessThan(0.3);
    }
    core.touches.advance(1000);
    expect(core.eventsOf(EventType.ZoomSettled)).toHaveLength(0);
  });

  it('keeps the photo under two fingers that pinch it below fit when its thumbnail was rounded', () => {
    const core = makeCore({ sizes: [[0, 0]] });
    core.openFrom(thumbnail({ ...SQUARE, height: 64 }), 0);
    core.touches.settle();
    const pan: [number, number] = [80, 200];
    const { touches } = core;
    touches.pinch(MIDDLE_OF_SCREEN, 200, 175, 200, { release: false, pan });
    const before = pictureAt(core);
    expect(before.y).toBeGreaterThan(450);
    react(core, 3000, 2010);
    expect(moved(before, pictureAt(core))).toBeLessThan(1);
  });

  it('changes a photo at once that is not the current one', () => {
    const core = makeCore({ index: 1, sizes: [[0, 0]] });
    core.setPicture(0, SQUARE);
    react(core, 4000, 3000);
    expect(core.box(0)).toMatchObject({ bounds: FIT, scaleX: 1, scaleY: 1 });
    expect(core.frame().needsFrame).toBe(false);
  });

  describe('that a shell finds in the content', () => {
    it.each<[string, (core: TestCore) => void]>([
      ['at rest', () => {}],
      [
        'after a double tap',
        ({ touches }) => {
          touches.doubleTap([100, 400]);
          touches.settle();
        },
      ],
      [
        'at the edge of the photo',
        (core) => {
          core.zoomTo(3);
          core.touches.drag([100, 422], [380, 500], 200, { holdMs: 100 });
          core.touches.settle();
        },
      ],
      [
        'at the zoom limit',
        ({ touches }) =>
          touches.pinch(MIDDLE_OF_SCREEN, 40, 380, 200, { release: false }),
      ],
      [
        'in a close',
        (core) => {
          core.closeInto(thumbnail(SQUARE));
          core.touches.advance(100);
        },
      ],
    ])('does what the same size from React does, %s', (_, move) => {
      const given = makeCore({ sizes: [[4000, 3000]] });
      const found = makeCore({ sizes: [[0, 0]] });
      shell(found, 4000, 3000);
      move(given);
      move(found);
      expect(found.frame()).toEqual(given.frame());
    });

    it.each<[string, (core: TestCore) => void]>([
      ['at rest', (core) => core.touches.settle()],
      ['while the photo goes to fit', (core) => core.touches.advance(60)],
      [
        'in a close',
        (core) => {
          core.closeInto(thumbnail(SQUARE));
          core.touches.advance(100);
        },
      ],
    ])('changes no frame when React has the same shape, %s', (_, move) => {
      const run = (found: number, width: number, late: boolean) => {
        const core = opened();
        shell(core, found, (found * 3) / 4);
        move(core);
        if (late) react(core, width, (width * 3) / 4);
        return play(core);
      };
      expect(run(4000, 4000, true)).toEqual(run(4000, 4000, false));
      // A third of these sizes is rounded another way.
      for (const width of [5712, 3024]) {
        expectSameFrames(
          run(width / 3, width, true),
          run(width / 3, width, false)
        );
      }
    });

    it('counts only as long as React gives none', () => {
      const core = makeCore();
      core.setDrawn(0, SQUARE);
      expect(fitOf(core)).toEqual(FIT);
      core.sync(5, ALL, { sizes: { 0: [0, 0] } });
      expect(fitOf(core)).toEqual(SQUARE_FIT);
      react(core, 4000, 2700);
      const given = makeCore({ sizes: [[4000, 2700]] });
      expect(fitOf(core)).toEqual(fitOf(given));
    });

    it('stays with its photo until React unmounts the page', () => {
      const core = makeCore({
        sizes: [
          [0, 0],
          [0, 0],
        ],
      });
      core.setDrawn(0, { width: 4000, height: 3000 });
      expect(fitOf(core, 1)).toEqual(PAGE);
      core.edit(6, pagesOf({ 100: 1, 101: 2 }));
      expect(fitOf(core, 1)).toEqual(FIT);
      expect(fitOf(core, 2)).toEqual(PAGE);
      core.sync(6, pagesOf({ 101: 2 }));
      core.sync(6, pagesOf({ 100: 1, 101: 2 }));
      expect(fitOf(core, 1)).toEqual(PAGE);
    });

    it('stays with a photo beside the current one when photos come in between', () => {
      const core = makeCore({
        count: 3,
        index: 1,
        sizes: [
          [4000, 3000],
          [4000, 3000],
          [0, 0],
        ],
      });
      core.setDrawn(2, { width: 4000, height: 3000 });
      expect(fitOf(core, 2)).toEqual(FIT);
      core.edit(5, pagesOf({ 100: 0, 101: 1, 900: 2, 901: 3, 102: 4 }));
      expect(fitOf(core, 4)).toEqual(FIT);
    });

    it('is not taken for a page that is not mounted, or for a custom page', () => {
      const core = makeCore({ sizes: [[0, 0]], fills: [1], mounted: [1] });
      core.setDrawn(0, { width: 4000, height: 3000 });
      core.setDrawn(1, { width: 4000, height: 3000 });
      core.sync(5, ALL);
      expect(fitOf(core, 0)).toEqual(PAGE);
      expect(fitOf(core, 1)).toEqual(PAGE);
    });
  });

  describe('after another one', () => {
    it.each<[string, [number, number], [number, number], number]>([
      ['of the same photo scaled down', [1170, 878], [4000, 3000], 0.3],
      ['of the same tall photo scaled down', [878, 1170], [3000, 4000], 0.3],
      ['of a small placeholder', [32, 24], [1170, 878], 0.3],
      ['of a placeholder with another shape', [32, 23], [4000, 3000], 10],
      ['of a tall placeholder with another shape', [23, 32], [3000, 4000], 10],
      ['of a placeholder of a 3:2 photo', [32, 21], [3000, 2000], 10],
      ['of a placeholder of a 16:9 photo', [32, 18], [1920, 1080], 0.3],
    ])(
      'goes on from the size on the screen, found %s, then from React',
      (_, found, real, most) => {
        for (const ms of [0, 8, 30, 60, 120, 250, 400]) {
          const core = opened();
          let last = pictureAt(core);
          const step = (limit: number) => {
            const now = pictureAt(core);
            expect(moved(last, now)).toBeLessThan(limit);
            last = now;
          };
          shell(core, ...found);
          step(0.01);
          for (let at = 0; at < ms; at += FRAME) {
            core.touches.advance(FRAME);
            step(10);
          }
          // The last percent of the way is over at once.
          const nearly = core.frame().scale < 1.01;
          react(core, ...real);
          step(nearly ? Math.max(most, 1.5) : most);
          for (let i = 0; i < 80; i++) {
            core.touches.advance(FRAME);
            step(10);
          }
          expect(core.frame().needsFrame).toBe(false);
          expectAtFit(core);
          const given = makeCore({ sizes: [real] });
          expect(fitOf(core)).toEqual(fitOf(given));
          const settled = core.eventsOf(EventType.ZoomSettled);
          expect(settled.length).toBeLessThanOrEqual(1);
        }
      }
    );
  });

  it('keeps the picture in place when the size comes with a change of the list', () => {
    const core = opened();
    const before = pictureAt(core);
    const sizes = { 0: [4000, 3000] as [number, number] };
    core.edit(6, pagesOf({ 100: 1, 101: 2 }), { sizes });
    expect(fitOf(core, 1)).toEqual(FIT);
    expectRect(pictureAt(core, 1), before);
    core.touches.settle();
    expect(core.box(1)).toMatchObject({ bounds: FIT, scaleX: 1, scaleY: 1 });
  });

  it.each([
    ['', false],
    [' under a finger that rests on it', true],
  ])('says how far a photo is zoomed in its own shape%s', (_, rests) => {
    const core = opened();
    core.zoomTo(2);
    core.touches.events.length = 0;
    if (rests) core.touches.down(1, MIDDLE_OF_SCREEN);
    core.touches.advance(600);
    react(core, 4000, 3000);
    expect(core.frame().needsFrame).toBe(false);
    const settled = () => core.eventsOf(EventType.ZoomSettled);
    expect(settled().map((event) => event.value)).toEqual([
      expect.closeTo((2 * 4) / 3, 4),
    ]);
    core.touches.release();
    core.touches.advance(1000);
    expect(settled()).toHaveLength(1);
  });

  it('keeps the picture in place when the photo draws in the commit that brings its size', () => {
    const core = opened();
    const before = pictureAt(core);
    react(core, 4000, 3000);
    core.setDrawn(0, { width: 1170, height: 878 });
    expectRect(pictureAt(core), before);
  });

  it('starts a close from where the last picture is when the thumbnail has another shape now', () => {
    const core = opened();
    const before = pictureAt(core);
    core.closeInto(thumbnail(WIDE));
    expectRect(pictureAt(core), { ...before, x: -65, width: 520 });
    core.touches.settle();
    expectRect(pictureAt(core), WIDE);
  });

  it.each<[string, number, Record<number, number>, number]>([
    ['after', 0, { 101: 0, 102: 1, 103: 2, 104: 3 }, 1],
    ['before', 1, { 100: 0, 102: 1, 103: 2, 104: 3 }, 0],
  ])(
    'lands the photo %s one that is deleted in the close on its thumbnail',
    (_, deleted, left, next) => {
      const sizes: Array<[number, number]> = [];
      sizes[deleted] = [4000, 3000];
      sizes[next] = [3000, 4000];
      const core = makeCore({ index: deleted, sizes });
      core.closeInto(thumbnail(SQUARE));
      core.touches.advance(100);
      core.edit(4, pagesOf(left), { focus: 0 });
      core.touches.settle();
      expectRect(seenAt(core), SQUARE);
      const photo = { x: 20, y: 84, width: 96, height: 128 };
      expectRect(shownAt(core.box(0), TALL_FIT), photo);
    }
  );

  it.each<[string, number, Record<number, number>, number]>([
    ['after', 0, { 101: 0, 102: 1, 103: 2, 104: 3 }, 1],
    ['before', 1, { 100: 0, 102: 1, 103: 2, 104: 3 }, 0],
  ])(
    'puts the photo %s one that is deleted in the opening into its place, and takes it to fit',
    (_, deleted, left, next) => {
      const sizes: Array<[number, number]> = [];
      sizes[deleted] = [4000, 3000];
      sizes[next] = [3000, 4000];
      const core = makeCore({ index: deleted, sizes });
      core.openFrom(thumbnail(SQUARE), 0);
      core.touches.advance(100);
      const place = shownAt(core.box(deleted), FIT);
      core.edit(4, pagesOf(left), { focus: 0 });
      const photo = () => shownAt(core.box(0), TALL_FIT);
      expectRect(photo(), inside(place, TALL_FIT));
      let last = photo();
      while (core.box(0).clips) {
        last = photo();
        core.touches.advance(FRAME);
      }
      expect(moved(last, photo())).toBeLessThan(1);
      expectAtFit(core);
    }
  );

  it('leaves a close alone in which another photo gets its size', () => {
    const run = (late: boolean) => {
      const core = makeCore({
        sizes: [
          [4000, 3000],
          [0, 0],
        ],
      });
      core.closeInto(thumbnail(SQUARE));
      core.touches.advance(100);
      if (late) core.setDrawn(1, { width: 3000, height: 4000 });
      return play(core).map((frame) => frame.pages[0]);
    };
    expect(run(true)).toEqual(run(false));
  });

  it('says nothing about the zoom after the close has begun', () => {
    const core = opened();
    core.zoomTo(2);
    core.touches.events.length = 0;
    core.closeInto(thumbnail(SQUARE));
    react(core, 4000, 3000);
    core.touches.settle();
    expect(core.touches.events.map((event) => event.type)).toEqual([
      EventType.CloseRequested,
      EventType.Closed,
    ]);
  });

  it('does not land on the thumbnail of an earlier close', () => {
    const core = makeCore();
    core.closeInto(thumbnail(SQUARE));
    core.touches.settle();
    core.engine.openWithoutTrigger(secondsOf(core));
    core.touches.settle();
    core.engine.command(Command.Close, 0, secondsOf(core));
    react(core, 3000, 4000);
    core.touches.settle();
    expect(core.frame().scale).toBeCloseTo(0.95, 3);
  });

  it('shows the photo that takes the place of a deleted one at fit at once', () => {
    const sizes: Array<[number, number]> = [
      [1000, 1000],
      [4000, 3000],
    ];
    const core = makeCore({ sizes });
    core.setPicture(1, SQUARE);
    core.edit(4, pagesOf({ 101: 0, 102: 1, 103: 2, 104: 3 }), { focus: 0 });
    expect(core.frame()).toMatchObject({ scale: 1, needsFrame: false });
    expect(core.box(0)).toMatchObject({ bounds: FIT, scaleX: 1, scaleY: 1 });
    core.touches.advance(1000);
    expect(core.eventsOf(EventType.ZoomSettled)).toHaveLength(0);
  });

  describe('of a photo that has drawn', () => {
    /** Where the image shows. As long as it has no size React contains it in the whole page, which is the same place. */
    const photoAt = (core: TestCore, fit: Rect) => shownAt(core.box(0), fit);

    /** A photo that opens. An image of it draws, and its size comes later. */
    interface Late {
      core: TestCore;
      draw: () => void;
      give: () => void;
    }

    const PHOTOS: Array<[number, number]> = [
      [4000, 3000],
      [3000, 4000],
      [1080, 1920],
      [1170, 2532],
    ];
    const PLACEHOLDERS: Array<[number, number]> = [
      [0, 0],
      [16, 16],
      [32, 23],
    ];

    /** Runs every photo with every image that can have drawn before, and the size from React and from a shell. Returns the runs in which something was off by more than a hundredth of a point. */
    const everyRun = (run: (start: () => Late, fit: Rect) => number) => {
      const wrong: string[] = [];
      for (const real of PHOTOS) {
        const fit = fitOf(makeCore({ sizes: [real] }));
        const own: [number, number] = [real[0] / 10, real[1] / 10];
        for (const image of [...PLACEHOLDERS, own]) {
          for (const give of [react, shell]) {
            const start = () => {
              const core = makeCore({ sizes: [[0, 0]] });
              core.openFrom(thumbnail(SQUARE), 0);
              return {
                core,
                draw: () => {
                  const picture = pictureAt(core);
                  shell(core, ...image);
                  expectRect(pictureAt(core), picture);
                },
                give: () => give(core, ...real),
              };
            };
            const off = run(start, fit);
            const giver = give === react ? 'React' : 'a shell';
            if (off > 0.01)
              wrong.push(`${real} from ${giver} after ${image}: ${off}`);
          }
        }
        freeEngines();
      }
      return wrong;
    };

    const open = ({ core, draw }: Late, move: (core: TestCore) => void) => {
      core.touches.settle();
      draw();
      core.touches.settle();
      move(core);
    };

    it.each<[string, (late: Late) => void]>([
      ...zooms.map(([name, move]): [string, (late: Late) => void] => [
        name,
        (late) => open(late, move),
      ]),
      ['at rest', (late) => open(late, () => {})],
      [
        'under two fingers',
        (late) =>
          open(late, ({ touches }) =>
            touches.pinch([120, 400], 100, 220, 150, { release: false })
          ),
      ],
      [
        'under a finger that moves it',
        (late) =>
          open(late, (core) => {
            core.zoomTo(3);
            const { touches } = core;
            touches.drag([100, 200], [300, 500], 200, { release: false });
          }),
      ],
      [
        'in a glide',
        (late) =>
          open(late, (core) => {
            core.zoomTo(3);
            core.touches.drag([200, 300], [160, 380], 80);
            core.touches.advance(40);
          }),
      ],
      [
        'in the opening',
        ({ core, draw }) => {
          core.touches.advance(60);
          draw();
          core.touches.advance(60);
        },
      ],
      [
        'in the close',
        (late) =>
          open(late, (core) => {
            core.closeInto(thumbnail(SQUARE));
            core.touches.advance(100);
          }),
      ],
    ])('does not move it %s', (_, move) => {
      const wrong = everyRun((start, fit) => {
        const late = start();
        const { core } = late;
        move(late);
        const [photo, seen] = [photoAt(core, fit), seenAt(core)];
        late.give();
        return Math.max(
          moved(photo, photoAt(core, fit)),
          moved(seen, seenAt(core))
        );
      });
      expect(wrong).toEqual([]);
    });

    it('does not move it while it fades in under Reduce Motion', () => {
      const wrong = everyRun((start, fit) => {
        const { core, draw, give } = start();
        core.engine.setReduceMotion(true);
        core.openFrom(thumbnail(SQUARE), 0);
        core.touches.advance(50);
        draw();
        core.touches.advance(50);
        const photo = photoAt(core, fit);
        give();
        return moved(photo, photoAt(core, fit));
      });
      expect(wrong).toEqual([]);
    });

    it.each([0, 1, 2])(
      'lands on the thumbnail with %d sizes on the way',
      (sizes) => {
        const wrong = everyRun((start) => {
          const { core, draw, give } = start();
          core.touches.settle();
          if (sizes < 2) draw();
          core.touches.settle();
          core.closeInto(thumbnail(SQUARE));
          core.touches.advance(60);
          if (sizes === 2) draw();
          core.touches.advance(60);
          if (sizes > 0) give();
          core.touches.settle();
          expect(core.eventsOf(EventType.Closed)).toHaveLength(1);
          const off = moved(SQUARE, pictureAt(core));
          return Math.max(off, moved(SQUARE, seenAt(core)));
        });
        expect(wrong).toEqual([]);
      }
    );

    /** Where a photo ends that was to end at rect: no larger than its limit, and without a gap that another place would close. */
    const limited = (rect: Rect, widest: number): Rect => {
      const cut = Math.min(1, widest / rect.width);
      const place = (start: number, length: number, screen: number) => {
        if (length <= screen) return (screen - length) / 2;
        const at = screen / 2 + (start - screen / 2) * cut;
        return Math.min(0, Math.max(screen - length, at));
      };
      const [width, height] = [rect.width * cut, rect.height * cut];
      const x = place(rect.x, width, PAGE.width);
      return { x, y: place(rect.y, height, PAGE.height), width, height };
    };

    it.each(zooms)(
      'ends where it was to end, within its new limits, %s',
      (_, move) => {
        const wrong = everyRun((start, fit) => {
          const [late, alone] = [start(), start()];
          open(late, move);
          open(alone, move);
          late.give();
          late.core.touches.settle();
          alone.core.touches.settle();
          const { maxScale } = late.core.engine.fitInfo(0);
          const goal = limited(photoAt(alone.core, fit), fit.width * maxScale);
          return moved(goal, photoAt(late.core, fit));
        });
        expect(wrong).toEqual([]);
      }
    );

    it('starts to move with the next frame when two sizes come at once', () => {
      const run = (...images: Array<[number, number]>) => {
        const core = opened();
        core.touches.now += 10_000;
        for (const image of images) shell(core, ...image);
        return play(core);
      };
      const once = run([1170, 878]);
      expect(once.length).toBeGreaterThan(40);
      expectSameFrames(run([1170, 877.9999], [1170, 878]), once);
    });

    it.each<[string, (core: TestCore) => void]>([
      ...zooms.filter(([name]) => name.startsWith('during')),
      [
        'in a glide',
        (core) => {
          core.zoomTo(3);
          core.touches.drag([200, 300], [160, 310], 80);
          core.touches.advance(40);
        },
      ],
      [
        'on the way back from a zoom past its limit, with another finger down',
        ({ touches }) => {
          touches.tap(MIDDLE_OF_SCREEN);
          touches.advance(60);
          const held = { release: false };
          touches.drag(MIDDLE_OF_SCREEN, [195, 672], 200, held);
          touches.down(2, [60, 700]);
          touches.up(1, [195, 672]);
          touches.advance(40);
        },
      ],
    ])('goes on with its speed as if nothing had come, %s', (name, move) => {
      let compared = 0;
      const wrong = everyRun((start, fit) => {
        const [late, alone] = [start(), start()];
        open(late, move);
        open(alone, move);
        late.give();
        let off = 0;
        for (let i = 0; i < 40; i++) {
          late.core.touches.advance(FRAME);
          alone.core.touches.advance(FRAME);
          const photo = photoAt(alone.core, fit);
          off = Math.max(off, moved(photo, photoAt(late.core, fit)));
        }
        alone.core.touches.settle(6000);
        const end = photoAt(alone.core, fit);
        const { maxScale } = late.core.engine.fitInfo(0);
        // The limits of a placeholder can hold a glide that the photo lets go on, and new limits can end any animation elsewhere.
        const held =
          name === 'in a glide' && fitOf(alone.core).height < fit.height;
        const elsewhere = moved(end, limited(end, fit.width * maxScale)) > 0.01;
        if (held || elsewhere) return 0;
        compared++;
        return off;
      });
      expect(wrong).toEqual([]);
      expect(compared).toBeGreaterThan(8);
    });

    describe('when its new limits are narrower', () => {
      /** A wide photo without a size, with its top at the lower edge of the screen. Zoomed as it is it belongs in the middle. */
      const below = () => {
        const core = opened();
        core.setDrawn(0, NO_SIZE);
        core.zoomTo(2.5);
        core.touches.drag([195, 100], [195, 800], 300, { holdMs: 100 });
        core.touches.settle();
        core.touches.events.length = 0;
        expect(photoAt(core, FIT).y).toBeGreaterThan(600);
        return core;
      };
      const middle = 422 - (292.5 * 2.5) / 2;

      it('springs into them and does not jump', () => {
        const core = below();
        const way = photoAt(core, FIT).y - middle;
        react(core, 4000, 3000);
        const places = [photoAt(core, FIT).y];
        while (core.touches.frame()) {
          places.push(photoAt(core, FIT).y);
          core.touches.now += FRAME;
        }
        places.push(photoAt(core, FIT).y);
        expect(places.at(-1)).toBeCloseTo(middle, 2);
        const steps = places.slice(1).map((y, i) => places[i]! - y);
        // The fastest frame of a spring from rest at this rate.
        expect(Math.max(...steps)).toBeLessThan(way * 0.07);
        expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
        expect(core.eventsOf(EventType.ZoomSettled)).toHaveLength(1);
        expect(core.frame().scale).toBeCloseTo(2.5, 4);
      });

      it.each<[string, (core: TestCore) => void]>([
        ['only lifts', () => {}],
        [
          'drags it on from there',
          (core) => {
            const { y } = photoAt(core, FIT);
            for (const to of [689, 640]) {
              core.touches.now += FRAME;
              core.touches.move([[1, [195, to]]]);
            }
            expect(photoAt(core, FIT).y).toBeLessThan(y - 1);
            expect(photoAt(core, FIT).y).toBeGreaterThan(y - 49);
            core.touches.advance(100);
          },
        ],
      ])('waits for a finger that rests on it and then %s', (_, move) => {
        const core = below();
        core.touches.down(1, [195, 700]);
        core.touches.advance(300);
        const before = photoAt(core, FIT);
        react(core, 4000, 3000);
        for (let i = 0; i < 40; i++) {
          expect(moved(before, photoAt(core, FIT))).toBeLessThan(0.01);
          core.touches.advance(FRAME);
        }
        move(core);
        expect(core.eventsOf(EventType.ZoomSettled)).toHaveLength(0);
        core.touches.release();
        core.touches.settle();
        expect(photoAt(core, FIT).y).toBeCloseTo(middle, 2);
        expect(core.eventsOf(EventType.ZoomSettled)).toHaveLength(1);
      });

      it('reports its zoom when a resting finger lifts, also when it is too little outside them to move', () => {
        const core = opened();
        core.setDrawn(0, NO_SIZE);
        core.zoomTo(2);
        core.touches.drag([195, 100], [195, 800], 300, { holdMs: 100 });
        core.touches.settle();
        core.touches.events.length = 0;
        core.touches.down(1, MIDDLE_OF_SCREEN);
        // At this size its top is 0.2 points below the edge of the screen.
        react(core, 3900, 8438);
        core.touches.advance(300);
        expect(core.eventsOf(EventType.ZoomSettled)).toHaveLength(0);
        core.touches.release();
        core.touches.settle();
        const settled = core.eventsOf(EventType.ZoomSettled);
        expect(settled.map((event) => event.value)).toEqual([2]);
      });

      it('leaves it under a finger, which takes it along', () => {
        const core = below();
        core.touches.drag([195, 700], [195, 690], 50, { release: false });
        const { y } = photoAt(core, FIT);
        react(core, 4000, 3000);
        expect(photoAt(core, FIT).y).toBeCloseTo(y, 2);
        core.touches.now += FRAME;
        core.touches.move([[1, [195, 640]]]);
        expect(photoAt(core, FIT).y).toBeLessThan(y - 1);
        core.touches.release();
        core.touches.settle();
        expect(photoAt(core, FIT).y).toBeCloseTo(middle, 2);
      });
    });

    it('says nothing when a zoomed photo stays as it is', () => {
      const core = opened();
      core.setDrawn(0, NO_SIZE);
      core.zoomTo(2);
      core.touches.events.length = 0;
      react(core, 4000, 3000);
      expect(core.frame().needsFrame).toBe(false);
      expect(core.eventsOf(EventType.ZoomSettled)).toHaveLength(0);
    });

    it.each([0, 50, 300, 1000])(
      'says once that a glide has ended when the size comes after %d ms',
      (ms) => {
        const core = opened();
        core.setDrawn(0, NO_SIZE);
        core.zoomTo(3);
        core.touches.drag([200, 300], [160, 380], 80);
        core.touches.events.length = 0;
        core.touches.advance(ms);
        react(core, 3000, 4000);
        core.touches.settle(6000);
        expect(core.eventsOf(EventType.ZoomSettled)).toHaveLength(1);
      }
    );

    it('goes on under two fingers as if nothing had come', () => {
      const wrong = everyRun((start, fit) => {
        const [late, alone] = [start(), start()];
        for (const each of [late, alone]) {
          open(each, ({ touches }) => {
            touches.pinch([195, 422], 100, 150, 100, { release: false });
            if (each === late) late.give();
            for (const x of [195, 205, 215]) {
              touches.now += FRAME;
              touches.move([
                [1, [x - 100, 430]],
                [2, [x + 100, 430]],
              ]);
            }
          });
        }
        return moved(photoAt(alone.core, fit), photoAt(late.core, fit));
      });
      expect(wrong).toEqual([]);
    });

    it.each<[string, Give]>([
      ['React gives', react],
      ['a shell finds', shell],
    ])(
      'does not spring to a size that %s after a square image had drawn',
      (_, give) => {
        const core = opened();
        shell(core, 32, 32);
        const photo = photoAt(core, FIT);
        give(core, 4000, 3000);
        expect(core.frame()).toMatchObject({ scale: 1, needsFrame: false });
        expect(photoAt(core, FIT)).toEqual(photo);
      }
    );

    it('fills its page as long as nobody knows the size, so nothing of it is cut off', () => {
      const core = makeCore({ sizes: [[0, 0]] });
      core.openFrom(thumbnail(SQUARE), 0);
      core.touches.advance(100);
      const rect = core.pictureRect(0);
      core.setDrawn(0, NO_SIZE);
      expect(fitOf(core)).toEqual(PAGE);
      expect(core.pictureRect(0)).toEqual(rect);
      let last = seenAt(core);
      while (core.box(0).clips) {
        last = seenAt(core);
        core.touches.advance(FRAME);
      }
      for (const side of ['x', 'y', 'width', 'height'] as const) {
        expect(Math.abs(last[side] - PAGE[side])).toBeLessThan(1);
      }
      core.closeInto(thumbnail(SQUARE));
      core.touches.advance(1);
      expect(seenAt(core).height).toBeGreaterThan(840);
      core.touches.settle();
      expectRect(seenAt(core), SQUARE);
    });

    it('can be moved to its edges when it is zoomed, also when nobody knows its size', () => {
      const core = opened();
      core.setDrawn(0, NO_SIZE);
      core.zoomTo(2);
      core.touches.drag([195, 200], [195, 700], 200, { holdMs: 100 });
      core.touches.settle();
      expect(photoAt(core, TALL_FIT).y).toBeGreaterThan(0);
    });

    it('keeps the size of its image when a later call only says that something shows', () => {
      const core = makeCore({ sizes: [[0, 0]] });
      core.openFrom(thumbnail(SQUARE), 0);
      core.setDrawn(0, { width: 4000, height: 3000 });
      core.touches.advance(100);
      const before = core.frame();
      core.setDrawn(0, NO_SIZE);
      expect(core.frame()).toEqual(before);
      expect(fitOf(core)).toEqual(FIT);
    });

    it('is another matter when React mounts the page again', () => {
      const core = opened();
      core.setDrawn(0, NO_SIZE);
      core.sync(5, pagesOf({ 101: 1 }));
      core.sync(5, ALL);
      core.setPicture(0, SQUARE);
      giveInPlace(core, () => react(core, 4000, 3000));
      expect(core.frame().scale).toBeCloseTo(4 / 3, 5);
    });

    it('still counts when photos are added before it', () => {
      const core = opened();
      core.setDrawn(0, NO_SIZE);
      core.edit(6, pagesOf({ 100: 1, 101: 2 }));
      const sizes = { 0: [4000, 3000] as [number, number] };
      core.sync(6, pagesOf({ 100: 1, 101: 2 }), { sizes });
      expect(core.frame()).toMatchObject({ currentIndex: 1, scale: 1 });
      expect(fitOf(core, 1)).toEqual(FIT);
    });
  });
});
