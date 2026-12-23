import {
  ALL,
  expectRect,
  FIT,
  makeCore,
  NOWHERE,
  numbersOf,
  PAGE,
  pagesOf,
  shownAt,
  SQUARE,
  thumbnail,
  type CoreOptions,
  type TestCore,
} from './harness';
import { Command, EventType, type Rect, type Thumbnail } from '../types';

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

it('has only finite numbers for every size of a photo and its thumbnail', () => {
  const core = makeCore();
  const sides = [1e-30, 1, 90, 1e30];
  const wrong: unknown[] = [];
  for (const width of sides) {
    for (const height of sides) {
      for (const size of sides.flatMap((w) => sides.map((h) => [w, h]))) {
        core.sync(5, ALL, { sizes: { 0: [size[0]!, size[1]!] } });
        core.openFrom(thumbnail({ ...BOX, width, height }), 0);
        const numbers = numbersOf([core.frame(), core.pictureRect(0)]);
        if (!numbers.every(Number.isFinite)) wrong.push([width, height, size]);
      }
    }
  }
  expect(wrong).toEqual([]);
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
