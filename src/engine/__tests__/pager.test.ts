import {
  FRAME,
  makeCore,
  makeEngine,
  play,
  secondsOf,
  SQUARE,
  thumbnail,
  type TestCore,
  type TestEngine,
} from './harness';
import {
  Command,
  EventType,
  PointerPhase,
  type PageBox,
  type ShellFrame,
} from '../types';

const STRIDE = 410;

describe('pager', () => {
  it('follows the finger one to one at fit', () => {
    const t = makeEngine();
    t.drag([300, 422], [200, 422], 200, { release: false });
    expect(t.out().pagerPosition).toBeCloseTo(100 / STRIDE, 3);
  });

  it('snaps back below a third of the width when slow', () => {
    const t = makeEngine();
    t.drag([300, 422], [200, 422], 400, { holdMs: 100 });
    t.settle();
    expect(t.out().pagerPosition).toBe(0);
    expect(t.eventsOf(EventType.IndexChanged)).toHaveLength(0);
  });

  it('commits past a third of the width', () => {
    const t = makeEngine();
    t.drag([350, 422], [200, 422], 400, { holdMs: 100 });
    t.settle();
    expect(t.out().currentIndex).toBe(1);
    expect(t.eventsOf(EventType.IndexChanged)).toEqual([
      expect.objectContaining({ index: 1 }),
    ]);
  });

  it('commits a short fast fling and never skips a page', () => {
    const t = makeEngine();
    t.drag([300, 422], [240, 422], 50);
    t.settle();
    expect(t.out().currentIndex).toBe(1);
    t.drag([380, 422], [20, 422], 60);
    t.settle();
    expect(t.out().currentIndex).toBe(2);
  });

  it('counts a fling during a settle from its target', () => {
    const t = makeEngine();
    t.drag([300, 422], [240, 422], 50);
    t.advance(50);
    t.drag([300, 422], [240, 422], 50);
    t.settle();
    expect(t.out().currentIndex).toBe(2);
  });

  it('rubber bands before the first page', () => {
    const t = makeEngine();
    t.drag([100, 422], [300, 422], 200, { release: false });
    const p = t.out().pagerPosition;
    expect(p).toBeLessThan(0);
    expect(p).toBeGreaterThan(-200 / STRIDE);
    t.up(1, [300, 422]);
    t.settle();
    expect(t.out().pagerPosition).toBe(0);
  });

  it('mirrors in right-to-left layouts', () => {
    const t = makeEngine({ rtl: true });
    t.drag([100, 422], [250, 422], 300, { holdMs: 100 });
    t.settle();
    expect(t.out().currentIndex).toBe(1);
  });

  it('returns to rest on cancel', () => {
    const t = makeEngine();
    t.drag([350, 422], [150, 422], 200, { release: false });
    t.cancel();
    t.settle();
    expect(t.out().pagerPosition).toBe(0);
  });

  it('lands exactly after a long frame gap', () => {
    const t = makeEngine();
    t.drag([350, 422], [150, 422], 200);
    t.now += 5000;
    expect(t.frame()).toBe(false);
    expect(t.out().pagerPosition).toBe(1);
  });

  it('catches a moving page where it was shown when the touch is stamped before the frame time', () => {
    const t = makeEngine({ index: 2 });
    t.drag([300, 422], [240, 422], 50);
    t.advance(40);
    const shown = t.out().pagerPosition;
    t.engine.pointer(PointerPhase.Down, [
      { id: 7, x: 200, y: 400, time: (t.now - 8) / 1000 },
    ]);
    expect(Math.abs(t.out().pagerPosition - shown) * STRIDE).toBeLessThan(0.5);
  });

  it('pinches, swipes to close and double taps once the page looks landed', () => {
    const tail = () => {
      const t = makeEngine({ index: 1 });
      t.drag([300, 422], [240, 422], 50);
      t.advance(350);
      return t;
    };
    const p = tail();
    p.pinch([195, 422], 100, 250, 300, { release: false });
    expect(p.page().scale).toBeGreaterThan(1.5);
    const d = tail();
    d.drag([195, 422], [195, 650], 200, { release: false });
    expect(d.out().dismissProgress).toBeGreaterThan(0.5);
    const z = tail();
    z.doubleTap([195, 422]);
    z.settle();
    expect(z.page().scale).toBeGreaterThan(1.5);
  });

  it('stays on the current page when a near commit is flicked back', () => {
    const t = makeEngine({ index: 2 });
    t.down(1, [390, 422]);
    for (let i = 1; i <= 40; i++) {
      t.now += 10;
      t.move([[1, [390 - i * 9, 422]]]);
    }
    t.advance(100);
    for (let i = 1; i <= 3; i++) {
      t.now += 8;
      t.move([[1, [30 + i * 10, 422]]]);
    }
    t.up(1, [60, 422]);
    t.settle();
    expect(t.out().currentIndex).toBe(2);
  });

  it('lands on the start page when a fling reverses the drag', () => {
    const t = makeEngine({ index: 1 });
    t.down(1, [20, 422]);
    for (let i = 1; i <= 30; i++) {
      t.now += 10;
      t.move([[1, [20 + i * 9, 422]]]);
    }
    for (let i = 1; i <= 6; i++) {
      t.now += 8;
      t.move([[1, [290 - i * 20, 422]]]);
    }
    t.up(1, [170, 422]);
    t.settle();
    expect(t.out().currentIndex).toBe(1);
  });

  it('returns to the start page when a short drag is flicked back', () => {
    const t = makeEngine({ index: 2 });
    t.drag([350, 422], [230, 422], 300, { release: false });
    for (let i = 1; i <= 4; i++) {
      t.now += 8;
      t.move([[1, [230 + i * 12, 422]]]);
    }
    t.up(1, [278, 422]);
    t.settle();
    expect(t.out().currentIndex).toBe(2);
  });

  it.each<[string, boolean, number]>([
    ['left to right', false, -1],
    ['right to left', true, 1],
  ])(
    'counts the direction of a release from where the finger landed, %s',
    (_, rtl, forward) => {
      const swipe = (moves: Array<[ms: number, way: number]>) => {
        const t = makeEngine({ index: 1, rtl });
        t.down(1, [195, 422]);
        let x = 195;
        for (const [ms, way] of moves) {
          t.now += ms;
          x = 195 + way * forward;
          t.move([[1, [x, 422]]]);
        }
        t.up(1, [x, 422]);
        t.settle();
        return t.out().currentIndex;
      };
      const fallsBackAsItLifts = swipe([
        [16, 40],
        [16, 39],
      ]);
      expect(fallsBackAsItLifts).toBe(2);
      const flickedBackToItsStart = swipe([
        [16, 12],
        [100, 100],
        [30, 55],
        [30, 6],
      ]);
      expect(flickedBackToItsStart).toBe(1);
    }
  );

  it('returns to the start page when a second finger flicks back', () => {
    const t = makeEngine({ index: 2 });
    t.drag([350, 422], [160, 422], 300, { release: false });
    t.down(2, [100, 600]);
    t.up(1, [160, 422]);
    for (let i = 1; i <= 5; i++) {
      t.now += 8;
      t.move([[2, [100 + i * 8, 600]]]);
    }
    t.up(2, [140, 600]);
    t.settle();
    expect(t.out().currentIndex).toBe(2);
  });

  it.each([
    ['forward', 300, 240, 3],
    ['back', 240, 300, 1],
  ])(
    'moves one page %s when a second fling starts before the first got going',
    (_, from, to, page) => {
      const t = makeEngine({ index: 2 });
      t.drag([from, 422], [to, 422], 50);
      t.advance(8);
      t.drag([from, 422], [to, 422], 50);
      t.settle();
      expect(t.out().currentIndex).toBe(page);
    }
  );

  it('stays under the finger that catches the strip several pages from its target', () => {
    const t = makeEngine();
    for (let i = 0; i < 4; i++) t.engine.command(Command.Next, 0, 0);
    t.advance(30);
    const shown = t.out().pagerPosition;
    expect(shown).toBeLessThan(1);
    t.drag([300, 422], [280, 422], 50, { release: false });
    expect(t.out().pagerPosition).toBeCloseTo(shown + 20 / STRIDE, 1);
    t.advance(100);
    t.up(1, [280, 422]);
    t.settle();
    expect(t.out().currentIndex).toBeLessThan(2);
  });

  it.each<[string, number, (t: TestEngine) => void]>([
    ['a fling', 3, () => {}],
    ['a slide to a far photo', 0, (t) => t.engine.command(Command.GoTo, 4, 0)],
  ])(
    'stays in the list when %s on a narrow screen is caught past the last page',
    (_, index, move) => {
      const t = makeEngine({ width: 60, height: 120, index });
      move(t);
      t.down(1, [58, 60]);
      t.now += 4;
      t.move([[1, [18, 60]]]);
      t.up(1, [18, 60]);
      t.advanceUntil(() => t.out().pagerPosition > 5);
      t.drag([40, 60], [20, 60], 20, { release: false });
      expect(t.out().currentIndex).toBe(4);
      t.release();
      t.settle();
      expect(t.out().currentIndex).toBe(4);
    }
  );

  it('stays under the finger that catches the strip past the first page', () => {
    const t = makeEngine();
    t.drag([60, 422], [360, 422], 300, { holdMs: 60 });
    t.advance(30);
    const shown = t.out().pagerPosition;
    expect(shown * STRIDE).toBeLessThan(-40);
    t.down(1, [200, 422]);
    t.now += 8;
    t.move([[1, [212, 422]]]);
    expect(t.out().pagerPosition).toBeCloseTo(shown, 5);
    t.now += 8;
    t.move([[1, [224, 422]]]);
    const pulled = (shown - t.out().pagerPosition) * STRIDE;
    expect(pulled).toBeGreaterThan(0);
    expect(pulled).toBeLessThan(12);
  });
});

describe('a slide to a far photo', () => {
  const PHOTOS = 60;

  /** A viewer at one photo, with the pages around it and around another one mounted. */
  const album = (index: number, other: number, rtl = false) => {
    const near = [index, other].flatMap((i) => [i - 2, i - 1, i, i + 1, i + 2]);
    const mounted = [...new Set(near)].filter((i) => i >= 0 && i < PHOTOS);
    return makeCore({ count: PHOTOS, index, rtl, mounted });
  };

  const send = (core: TestCore, command: Command, index = 0) =>
    core.engine.command(command, index, secondsOf(core));

  const listed = ({ pages, pageCount }: ShellFrame) =>
    pages.slice(0, pageCount);

  /** The photos that show on the screen, in the order in which they come in. */
  const seenIn = (frames: ShellFrame[]) => {
    const showing = frames.flatMap(listed).filter((page) => {
      return Math.abs(page.pageX) < 390;
    });
    return [...new Set(showing.map((page) => page.index))];
  };

  /** One page in every frame that lists it. */
  const boxesOf = (frames: ShellFrame[], index: number): PageBox[] =>
    frames.flatMap(listed).filter((page) => page.index === index);

  const indexesSent = (core: TestCore) =>
    core.eventsOf(EventType.IndexChanged).map((event) => event.index);

  const rising = (values: number[]) => [...values].sort((a, b) => a - b);

  describe.each<[string, boolean]>([
    ['left to right', false],
    ['right to left', true],
  ])('in a layout from %s', (_, rtl) => {
    it.each([
      [3, 50],
      [50, 3],
    ])('takes only photo %d off the screen and photo %d in', (from, to) => {
      const core = album(from, to, rtl);
      send(core, Command.GoTo, to);
      const frames = play(core);
      expect(seenIn(frames)).toEqual([from, to]);
      const forward = to > from ? 1 : -1;
      const side = rtl ? forward : -forward;
      const way = boxesOf(frames, from).map((page) => page.pageX * side);
      expect(way).toEqual(rising(way));
      expect(way[0]).toBeCloseTo(0, 5);
      expect(way.at(-1)).toBeCloseTo(STRIDE, 0);
      const turned = frames.map((frame) =>
        Math.abs(frame.pagerPosition - from)
      );
      expect(turned).toEqual(rising(turned));
      expect([turned[0], turned.at(-1)]).toEqual([0, 47]);
      way.forEach((x, i) =>
        expect(turned[i]).toBeCloseTo((x / STRIDE) * 47, 3)
      );
      expect(indexesSent(core)).toEqual([to]);
      expect(listed(core.frame()).map((page) => page.index)).toEqual([
        to - 1,
        to,
        to + 1,
      ]);
    });
  });

  it('takes as long as a turn to the next page', () => {
    const slide = album(3, 50);
    send(slide, Command.GoTo, 50);
    const turn = album(3, 50);
    send(turn, Command.Next);
    const [slides, turns] = [play(slide), play(turn)];
    expect(slides.length).toBe(turns.length);
    // The last frame is at rest, where photo 3 is far away again.
    expect(boxesOf(slides, 3)).toEqual(boxesOf(turns.slice(0, -1), 3));
  });

  it('shrinks a zoomed photo on its way out as a turn to the next page does', () => {
    const leave = (command: Command, index?: number) => {
      const core = album(3, 50);
      core.zoomTo(2);
      send(core, command, index);
      return boxesOf(play(core).slice(0, -1), 3);
    };
    const boxes = leave(Command.GoTo, 50);
    expect(boxes[0]!.scaleX).toBeCloseTo(2, 2);
    expect(boxes.at(-1)!.scaleX).toBeCloseTo(1, 2);
    expect(boxes).toEqual(leave(Command.Next));
  });

  describe('from photo 3 to 50, caught half way', () => {
    const caught = (x = 100, points = 200) => {
      const core = album(3, 50);
      send(core, Command.GoTo, 50);
      core.touches.advanceUntil(() => core.box(3).pageX < -points);
      const { pageX } = core.box(3);
      core.touches.down(1, [x, 422]);
      core.touches.advance(100);
      expect(core.box(3).pageX).toBe(pageX);
      expect(core.box(50).pageX).toBeCloseTo(pageX + STRIDE, 3);
      return { core, pageX };
    };

    it('lands on 50 when the finger lets go', () => {
      const { core } = caught();
      core.touches.release();
      expect(seenIn(play(core))).toEqual([3, 50]);
      expect(core.frame().currentIndex).toBe(50);
    });

    it('lands on 3 when the finger takes it back', () => {
      const { core, pageX } = caught();
      const { touches } = core;
      for (const x of [111, 211, 451]) {
        touches.now += 100;
        touches.move([[1, [x, 422]]]);
        // The strip follows from where the finger was claimed, and not past photo 3.
        const place = Math.min(0, pageX + x - 111);
        expect(core.box(3).pageX).toBeCloseTo(place, 3);
      }
      touches.advance(100);
      touches.release();
      expect(seenIn(play(core))).toEqual([3]);
      expect(core.frame()).toMatchObject({ currentIndex: 3, pagerPosition: 3 });
      expect(indexesSent(core)).toEqual([]);
      send(core, Command.Next);
      expect(seenIn(play(core))).toEqual([3, 4]);
    });

    it('goes on under another finger right after photo 3 has left the screen', () => {
      const { core } = caught(350);
      const { touches } = core;
      touches.move([[1, [339, 422]]]);
      touches.down(2, [200, 600]);
      touches.now += 100;
      touches.move([[1, [80, 422]]]);
      expect(seenIn([core.frame()])).toEqual([50, 51]);
      const { pageX } = core.box(50);
      touches.up(1, [80, 422]);
      touches.now += 100;
      touches.move([[2, [190, 600]]]);
      expect(core.box(50).pageX).toBeCloseTo(pageX - 10, 3);
    });

    it('counts a flick from where the drag began, also after photo 3 has left the screen', () => {
      const { core } = caught(350, 330);
      for (const [to, ms] of [
        [339, 100],
        [240, 100],
        [379, 100],
        [371, 8],
        [363, 8],
      ] as const) {
        core.touches.now += ms;
        core.touches.move([[1, [to, 422]]]);
      }
      expect(seenIn([core.frame()])).toEqual([49, 50]);
      core.touches.release();
      play(core);
      expect(core.frame().currentIndex).toBe(50);
    });
  });

  it.each([
    ['the first photo all the way back', 1, 3],
    ['the photo after the far one all the way in', -1, 51],
  ])('is over when a finger has pulled %s', (_, side, index) => {
    const core = album(3, 50);
    send(core, Command.GoTo, 50);
    core.touches.advanceUntil(() => core.box(3).pageX < -200);
    const x = 195 - side * 330;
    core.touches.drag([x, 422], [x + side * 660, 422], 330);
    expect(core.box(index).pageX).toBe(0);
    const near = [index - 1, index, index + 1];
    expect(listed(core.frame()).map((page) => page.index)).toEqual(near);
    const seen = seenIn(play(core));
    expect(seen.every((photo) => near.includes(photo))).toBe(true);
    expect(core.frame().currentIndex).toBe(index);
  });

  describe('from photo 3 to 50, with another command on the way', () => {
    const sliding = () => {
      const core = album(3, 50);
      send(core, Command.GoTo, 50);
      core.touches.advance(60);
      return { core, pageX: core.box(3).pageX };
    };

    it.each<[string, Command, number]>([
      ['Next', Command.Next, 0],
      ['a jump to the photo beside it', Command.GoTo, 51],
    ])('passes 50 with %s', (_, command, index) => {
      const { core, pageX } = sliding();
      send(core, command, index);
      expect(core.box(3).pageX).toBe(pageX);
      expect(seenIn(play(core))).toEqual([3, 50, 51]);
      expect(indexesSent(core)).toEqual([51]);
    });

    it('turns round when it is to go back to 3', () => {
      const { core, pageX } = sliding();
      send(core, Command.GoTo, 3);
      expect(core.box(3).pageX).toBe(pageX);
      expect(seenIn(play(core))).toEqual([3, 50]);
      expect(core.frame()).toMatchObject({ currentIndex: 3, pagerPosition: 3 });
      expect(indexesSent(core)).toEqual([]);
    });
  });

  describe.each<[string, boolean]>([
    ['left to right', false],
    ['right to left', true],
  ])('in the middle of a motion, %s', (_, rtl) => {
    /** Where the photos on the screen are, from the side the strip comes from. */
    const placesOf = (core: TestCore) =>
      new Map(
        listed(core.frame())
          .filter((page) => Math.abs(page.pageX) < 390)
          .map((page) => [page.index, rtl ? -page.pageX : page.pageX])
      );

    /** Runs frames of a millisecond until a photo is this many points off its place. */
    const runTo = (core: TestCore, index: number, points: number) => {
      while (Math.abs(core.box(index).pageX) < points) core.touches.advance(1);
      return core;
    };

    const byNext = () => {
      const core = album(7, 50, rtl);
      send(core, Command.Next);
      return runTo(core, 7, 205);
    };
    const bySwipe = () => {
      const core = album(7, 50, rtl);
      const [from, to] = rtl ? [100, 160] : [290, 230];
      core.touches.drag([from, 422], [to, 422], 50);
      return runTo(core, 7, 205);
    };
    const farSlide = (points = 205) => {
      const core = album(3, 50, rtl);
      send(core, Command.GoTo, 50);
      return runTo(core, 3, points);
    };

    it.each<[string, number, () => TestCore, number[]]>([
      ['a turn from 7 to 8', 50, byNext, [7, 8, 50]],
      ['a turn from 7 to 8', 2, byNext, [7, 8, 2]],
      ['a swipe from 7 to 8', 50, bySwipe, [7, 8, 50]],
      ['a swipe from 7 to 8', 2, bySwipe, [7, 8, 2]],
      ['a slide from 3 to 50', 57, farSlide, [3, 50, 57]],
      ['a slide from 3 to 50', 1, farSlide, [3, 50, 1]],
    ])('moves nothing in %s when it is to go to %d', (__, to, start, seen) => {
      const core = start();
      const [first] = placesOf(core).keys();
      const xOf = () => placesOf(core).get(first!)!;
      const last = xOf();
      core.touches.advance(1);
      const before = placesOf(core);
      const { pagerPosition } = core.frame();
      send(core, Command.GoTo, to);
      for (const [index, x] of placesOf(core)) {
        expect(Math.abs(x - before.get(index)!)).toBeLessThan(0.01);
      }
      expect(core.frame().pagerPosition).toBeCloseTo(pagerPosition, 3);
      const step = xOf() - last;
      const at = xOf();
      core.touches.advance(1);
      expect(xOf() - at).toBeCloseTo(step, 0);
      expect(Math.abs(xOf() - at - step)).toBeLessThan(Math.abs(step) * 0.2);
      const frames = play(core);
      expect(seenIn(frames)).toEqual(seen);
      const positions = frames.map((frame) => frame.pagerPosition);
      const furthest = positions.indexOf(
        to < pagerPosition ? Math.max(...positions) : Math.min(...positions)
      );
      const way = positions.slice(furthest).map((n) => Math.abs(n - to));
      expect(way).toEqual(rising(way).reverse());
      expect(core.frame().pagerPosition).toBe(to);
      expect(indexesSent(core)).toEqual([to]);
    });

    it('leaves out a target that does not show yet', () => {
      const core = farSlide(1);
      const { pageX } = core.box(3);
      expect(Math.abs(pageX)).toBeLessThan(20);
      send(core, Command.GoTo, 57);
      expect(core.box(3).pageX).toBe(pageX);
      expect(seenIn(play(core))).toEqual([3, 57]);
      expect(indexesSent(core)).toEqual([57]);
    });

    it('forgets a target that does not show yet when it is to go back', () => {
      const core = farSlide(15);
      send(core, Command.GoTo, 3);
      const indexes = listed(core.frame()).map((page) => page.index);
      expect(indexes).toEqual([2, 3, 4]);
      const frames = play(core);
      expect(
        Math.max(...boxesOf(frames, 3).map((page) => Math.abs(page.pageX)))
      ).toBeGreaterThan(20);
      expect(seenIn(frames)).toEqual([3, 4]);
      expect(core.frame()).toMatchObject({ currentIndex: 3, pagerPosition: 3 });
    });

    it.each([
      [4, 3, 10, 50],
      [5, 3, 10, 50],
      [4, 3, 120, 50],
      [20, 3, 120, 50],
      [49, 3, 120, 50],
      [4, 50, 290, 3],
      [20, 50, 290, 3],
      [49, 50, 290, 3],
    ])(
      'goes to %d, from between the two, beside photo %d, which shows more',
      (to, stays, points, goes) => {
        const core = farSlide(points);
        const { pageX } = core.box(stays);
        send(core, Command.GoTo, to);
        expect(core.box(stays).pageX).toBe(pageX);
        const side = stays < to === rtl ? -1 : 1;
        expect(core.box(to).pageX).toBeCloseTo(pageX + side * STRIDE, 3);
        expect(placesOf(core).has(goes)).toBe(false);
        const frames = play(core);
        expect(seenIn(frames)).toEqual([stays, to].sort((x, y) => x - y));
        const near = [stays, to].flatMap((index) => [
          index - 1,
          index,
          index + 1,
        ]);
        for (const { index } of frames.flatMap(listed)) {
          expect(near).toContain(index);
        }
        expect(indexesSent(core)).toEqual([to]);
      }
    );

    it('goes to the photo before the far one, and moves nothing', () => {
      const core = farSlide();
      core.touches.advance(20);
      const { pageX } = core.box(50);
      send(core, Command.Previous);
      expect(core.box(50).pageX).toBe(pageX);
      expect(core.frame().currentIndex).toBe(49);
      expect(new Set(seenIn(play(core)))).toEqual(new Set([49, 50]));
      expect(indexesSent(core)).toEqual([49]);
    });

    it('goes on in the list under a finger that catches three photos', () => {
      const core = byNext();
      send(core, Command.GoTo, 50);
      const side = rtl ? 1 : -1;
      const x = 195 - side * 150;
      const frames: ShellFrame[] = [];
      core.touches.down(1, [x, 422]);
      for (let by = 11; by <= 300; by += 17) {
        core.touches.now += FRAME;
        core.touches.move([[1, [x + side * by, 422]]]);
        frames.push(core.frame());
        const apart = core.box(9).pageX - core.box(8).pageX;
        expect(apart).toBeCloseTo(-side * STRIDE, 3);
      }
      expect(seenIn(frames)).toEqual([7, 8, 9]);
      core.touches.advance(100);
      core.touches.release();
      play(core);
      expect(indexesSent(core)).toEqual([core.frame().currentIndex]);
      expect([8, 9]).toContain(core.frame().currentIndex);
    });

    it('has the photo before the far one beside it once that is all that shows', () => {
      const core = farSlide();
      const side = rtl ? 1 : -1;
      const x = 195 - side * 100;
      const pull = (by: number) => {
        core.touches.now += FRAME;
        core.touches.move([[1, [x + side * by, 422]]]);
        return [...placesOf(core).keys()];
      };
      core.touches.down(1, [x, 422]);
      expect(pull(11)).toEqual([3, 50]);
      const left = Math.abs(core.box(50).pageX);
      expect(pull(11 + left)).toEqual([50]);
      expect(core.box(50).pageX).toBeCloseTo(0, 3);
      expect(pull(11 + left - 60)).toEqual([49, 50]);
    });
  });

  it.each([10, 20, 30, 60])(
    'follows far jumps that come %d times a second, and moves nothing at once',
    (calls) => {
      const turn = album(3, 4);
      send(turn, Command.Next);
      const aTurn = play(turn).length;
      const frames = 120 / calls;
      for (const step of [2, 3, 4, 5]) {
        const core = makeCore({ count: 400, mounted: [0, 1, 2] });
        const onScreen = () =>
          listed(core.frame()).filter((page) => Math.abs(page.pageX) < 390);
        /** The photo in the middle of the screen. */
        const middle = () =>
          onScreen().reduce((a, b) =>
            Math.abs(b.pageX) < Math.abs(a.pageX) ? b : a
          ).index;
        const seen: number[] = [];
        for (let frame = 0; frame < 120; frame++) {
          if (frame % frames === 0) {
            const before = onScreen();
            send(core, Command.GoTo, (frame / frames + 1) * step);
            const after = onScreen();
            expect(after.map((page) => page.index)).toEqual(
              before.map((page) => page.index)
            );
            after.forEach((page, i) =>
              expect(Math.abs(page.pageX - before[i]!.pageX)).toBeLessThan(0.01)
            );
          }
          core.touches.advance(FRAME);
          seen.push(middle());
        }
        const rest = play(core);
        expect(rest.length).toBeLessThan(2 * aTurn);
        expect(seen).toEqual(rising(seen));
        expect(core.frame().currentIndex).toBe(calls * step);
        expect(indexesSent(core)).toEqual([calls * step]);
      }
    }
  );

  it('ends on its photo at once when the screen changes its size', () => {
    const core = album(3, 50);
    send(core, Command.GoTo, 50);
    core.touches.advance(60);
    core.setViewport(844, 390);
    expect(core.frame()).toMatchObject({ currentIndex: 50, pagerPosition: 50 });
    expect(seenIn(play(core))).toEqual([50]);
    expect(indexesSent(core)).toEqual([50]);
  });

  it('goes on to its photo when the viewer closes', () => {
    const core = album(3, 50);
    send(core, Command.GoTo, 50);
    core.touches.advance(60);
    core.closeInto(thumbnail(SQUARE));
    expect(seenIn(play(core))).toEqual([3, 50]);
    expect(core.box(50).pageX).toBe(0);
    const events = core.touches.events.map(({ type, index }) => [type, index]);
    expect(events).toEqual([
      [EventType.IndexChanged, 50],
      [EventType.CloseRequested, 50],
      [EventType.Closed, 50],
    ]);
  });

  describe.each([
    [30, 0, 1],
    [30, 59, 58],
    [0, 59, 58],
    [59, 0, 1],
  ])('from photo %d to %d at the end of the list', (from, to, beside) => {
    const side = to === 0 ? 1 : -1;

    /** Catches the strip half way and pulls it past the end, by more than a page. */
    const pull = (start: number, holdMs: number, ms: number) => {
      const core = album(start, to);
      send(core, Command.GoTo, to);
      core.touches.advanceUntil(() => Math.abs(core.box(to).pageX) < 205);
      const x = 195 - side * 150;
      const end: [number, number] = [x + side * 700, 422];
      core.touches.drag([x, 422], end, ms, { holdMs, release: false });
      const pulled = core.frame();
      core.touches.release();
      return [pulled, ...play(core)];
    };

    it.each([
      ['flings', 0, 700],
      ['lets go of', 100, 700],
      ['throws', 0, 8],
    ])(
      'stays on the rubber band as after a turn when a finger %s it',
      (_, holdMs, ms) => {
        const [far, near] = [pull(from, holdMs, ms), pull(beside, holdMs, ms)];
        const past = boxesOf(far, to)[0]!.pageX * side;
        expect(past).toBeGreaterThan(100);
        expect(past).toBeLessThan(200);
        const wayOf = (frames: ShellFrame[]) => [
          ...boxesOf(frames, to).map((page) => page.pageX),
          ...frames.map((frame) => frame.pagerPosition),
        ];
        const [way, turn] = [wayOf(far), wayOf(near)];
        expect(way.length).toBe(turn.length);
        way.forEach((n, i) => expect(n).toBeCloseTo(turn[i]!, 3));
        expect(far.at(-1)).toMatchObject({
          currentIndex: to,
          pagerPosition: to,
        });
      }
    );
  });

  it('stays on the last photo after a fling, and under a finger that catches it past that one', () => {
    const core = album(30, 59);
    const { touches } = core;
    send(core, Command.GoTo, 59);
    touches.advanceUntil(() => core.box(59).pageX < 120);
    touches.drag([300, 422], [240, 422], 24);
    expect(core.frame().currentIndex).toBe(59);
    touches.advanceUntil(() => core.box(59).pageX < -8);
    const { pageX } = core.box(59);
    touches.down(1, [200, 422]);
    touches.now += 8;
    touches.move([[1, [188, 422]]]);
    expect(core.box(59).pageX).toBeCloseTo(pageX, 3);
  });

  it('lets two fingers zoom the photo that comes in as in a turn', () => {
    const zoomed = (command: Command, index?: number) => {
      const core = album(3, 50);
      send(core, command, index);
      core.touches.advance(100);
      core.touches.pinch([250, 422], 100, 200, 100, { release: false });
      const { currentIndex, scale, translateX, translateY } = core.frame();
      const { pageX } = core.box(currentIndex);
      return { scale, translateX, translateY, pageX, leaving: core.box(3) };
    };
    const photo = zoomed(Command.GoTo, 50);
    expect(photo.scale).toBeCloseTo(2, 1);
    expect(photo).toEqual(zoomed(Command.Next));
  });

  it('leaves nothing out once it is over, also when its photo is then the first of the list', () => {
    const core = album(3, 50);
    send(core, Command.GoTo, 50);
    core.touches.settle();
    core.engine.setItems(10, 0);
    expect(listed(core.frame()).map((page) => page.index)).toEqual([0, 1]);
    core.touches.drag([60, 422], [360, 422], 100);
    expect(seenIn(play(core))).toEqual([0]);
    send(core, Command.Next);
    expect(seenIn(play(core))).toEqual([0, 1]);
  });

  it('is a turn when the photo is the next one, and nothing for the one on the screen', () => {
    const [jump, turn, stay] = [album(3, 4), album(3, 4), album(3, 4)];
    send(jump, Command.GoTo, 4);
    send(turn, Command.Next);
    expect(play(jump)).toEqual(play(turn));
    const before = stay.frame();
    send(stay, Command.GoTo, 3);
    stay.touches.advance(FRAME);
    expect(stay.frame()).toEqual(before);
    expect(indexesSent(stay)).toEqual([]);
  });
});
