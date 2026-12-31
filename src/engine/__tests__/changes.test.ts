import { makeEngine, THUMBNAIL, type Point, type TestEngine } from './harness';
import { BackPhase, Claim, Command, EventType } from '../types';

describe('size and item changes', () => {
  it('keeps the zoom and the center point across a rotation', () => {
    const t = makeEngine();
    t.pinch([195, 422], 100, 200, 300);
    t.settle();
    const before = t.page();
    const centerContent = [
      (195 - before.translateX) / 2,
      (422 - before.translateY) / 2,
    ];
    t.engine.setViewport(844, 390);
    t.frame();
    const after = t.page();
    expect(after.scale).toBeCloseTo(2, 3);
    const fit = t.engine.fitInfo(0).fit;
    const ratio = fit.width / 390;
    expect(after.translateX + centerContent[0]! * ratio * 2).toBeCloseTo(
      422,
      0
    );
  });

  it('jumps a settle to its target', () => {
    const t = makeEngine();
    t.drag([350, 422], [150, 422], 200);
    t.engine.setViewport(400, 800);
    t.frame();
    expect(t.out().pagerPosition).toBe(1);
  });

  it('ends a glide where it was going when the screen changes its size', () => {
    const glide = () => {
      const t = makeEngine();
      t.pinch([195, 422], 100, 200, 300);
      t.settle();
      t.drag([205, 422], [185, 422], 100);
      t.advance(50);
      return t;
    };
    const whole = glide();
    whole.settle();
    whole.engine.setViewport(400, 844);
    const cut = glide();
    const before = cut.page().translateX;
    cut.engine.setViewport(400, 844);
    expect(cut.page().translateX).toBeCloseTo(whole.page().translateX, 2);
    expect(cut.page().translateX).toBeLessThan(before - 50);
  });

  it.each<[string, (t: TestEngine) => void]>([
    ['a page turn', (t) => t.engine.command(Command.Next, 0, 0)],
    ['a zoom', (t) => t.doubleTap([195, 422])],
    [
      'a glide',
      (t) => {
        t.pinch([195, 422], 100, 200, 300);
        t.settle();
        t.drag([205, 422], [185, 422], 100);
      },
    ],
    [
      'the way back from a close drag',
      (t) => t.drag([195, 322], [195, 472], 300, { holdMs: 100 }),
    ],
    [
      'the way back from a pinch below fit',
      (t) => t.pinch([195, 422], 200, 170, 200),
    ],
    [
      'the way back from a back gesture',
      (t) => {
        t.engine.back(BackPhase.Start, 0, 0);
        t.engine.back(BackPhase.Progress, 0.8, 0);
        t.engine.back(BackPhase.Cancel, 0, 0);
      },
    ],
    ['the opening', (t) => t.engine.openFrom(THUMBNAIL, 0)],
    [
      'a close onto a thumbnail',
      (t) => {
        t.engine.command(Command.Close, 0, 0);
        t.engine.setCloseTarget(THUMBNAIL);
      },
    ],
    ['a close that flies out', (t) => t.drag([195, 400], [195, 460], 50)],
    ['a swipe', (t) => t.drag([300, 422], [200, 422], 200, { release: false })],
    [
      'a close drag',
      (t) => t.drag([195, 322], [195, 402], 200, { release: false }),
    ],
    [
      'a pinch over a moving strip',
      (t) => {
        t.pinch([195, 422], 100, 200, 300);
        t.settle();
        t.drag([60, 422], [355, 422], 300, { holdMs: 60 });
        t.advance(30);
        t.pinch([195, 422], 100, 130, 40, { release: false });
      },
    ],
  ])('goes on with %s when only the safe area changes', (_, start) => {
    const play = (safeAreaChanges: boolean) => {
      const t = makeEngine({ index: 1 });
      start(t);
      t.advance(40);
      expect(t.out().needsFrame || t.out().claim === Claim.Claimed).toBe(true);
      if (safeAreaChanges) {
        const insets = { top: 59, left: 0, bottom: 34, right: 0 };
        t.engine.setViewport(390, 844, insets);
      }
      const seen = [t.out()];
      const look = (frames: number) => {
        for (let i = 0; i < frames; i++) {
          t.advance(1000 / 120);
          seen.push(t.out());
        }
      };
      look(12);
      t.release();
      look(120);
      return { seen, events: t.events };
    };
    expect(play(true)).toEqual(play(false));
  });

  it('finishes a committed close at once', () => {
    const t = makeEngine();
    t.drag([195, 400], [195, 460], 50);
    t.engine.setViewport(844, 390);
    t.frame();
    expect(t.eventsOf(EventType.Closed)).toHaveLength(1);
  });

  it('clamps the index when items go away', () => {
    const t = makeEngine({ index: 4 });
    t.engine.setItems(3, 4);
    t.frame();
    expect(t.out().currentIndex).toBe(2);
    expect(t.eventsOf(EventType.IndexChanged)).toEqual([
      expect.objectContaining({ index: 2 }),
    ]);
  });

  it('resets the zoom when the current item is replaced at the same index', () => {
    const t = makeEngine({ index: 2 });
    t.pinch([195, 422], 100, 200, 300);
    t.settle();
    t.engine.setItems(4, 2, true);
    t.engine.setItemSize(2, 3000, 4000);
    t.frame();
    expect(t.page().scale).toBe(1);
    expect(t.eventsOf(EventType.IndexChanged)).toEqual([
      expect.objectContaining({ index: 2 }),
    ]);
  });

  it('keeps a swipe under the finger when photos are added', () => {
    const t = makeEngine({ index: 1 });
    t.drag([300, 422], [250, 422], 100, { release: false });
    const before = t.out().pagerPosition;
    expect(before).toBeGreaterThan(1.1);
    t.engine.setItems(9, 1);
    expect(t.out().pagerPosition).toBeCloseTo(before, 5);
    t.now += 8;
    t.move([[1, [240, 422]]]);
    expect(t.out().pagerPosition).toBeCloseTo(before + 10 / 410, 4);
  });

  it.each([
    ['left to right', false, 350, 150, 149],
    ['right to left', true, 150, 350, 351],
  ])(
    'does not move the strip pulled past the last photo when photos are added, %s',
    (_, rtl, from, to, next) => {
      const items = Array(2).fill([4000, 3000]);
      const t = makeEngine({ index: 1, rtl, items });
      t.drag([from, 422], [to, 422], 200, { release: false });
      const before = t.out().pagerPosition;
      expect(before).toBeGreaterThan(1.1);
      t.engine.setItems(6, 1);
      t.now += 8;
      t.move([[1, [next, 422]]]);
      expect(t.out().pagerPosition).toBeCloseTo(before + 1 / 410, 4);
    }
  );

  it('keeps a close drag on its photo when others are added before it', () => {
    const t = makeEngine({ index: 1 });
    t.drag([195, 422], [195, 522], 300, { release: false });
    const before = t.page();
    expect(before.scale).toBeLessThan(0.95);
    t.engine.setItems(7, 3);
    expect(t.page()).toEqual({ ...before, index: 3 });
  });

  it('ends a cancelled close drag when its photo leaves the list', () => {
    const t = makeEngine({ index: 2 });
    t.drag([195, 322], [195, 522], 400, { holdMs: 100 });
    t.engine.command(Command.Next, 0, t.now / 1000);
    t.advance(30);
    expect(t.out().dismissProgress).toBeGreaterThan(0.5);
    t.engine.setItems(1, 0);
    expect(t.out().dismissProgress).toBe(0);
    expect(t.out().backdropOpacity).toBe(1);
  });

  it('does not move the last photo, zoomed and pulled past its edge, when photos are added', () => {
    const t = makeEngine({ index: 1, items: Array(2).fill([4000, 3000]) });
    t.pinch([195, 422], 100, 200, 300);
    t.settle();
    t.drag([380, 422], [80, 422], 300, { release: false });
    const before = t.screenX();
    expect(before).toBeLessThan(-410);
    t.engine.setItems(6, 1);
    t.now += 8;
    t.move([[1, [79, 422]]]);
    expect(Math.abs(t.screenX() - before)).toBeLessThan(1);
    expect(t.out().pagerPosition).toBe(1);
  });

  it('does not move a photo held past its edge and pushed when photos are added', () => {
    const t = makeEngine({ index: 1 });
    t.pinch([195, 422], 100, 200, 300, { pan: [280, 0] });
    t.advance(16);
    t.drag([100, 422], [140, 422], 8, { release: false });
    const before = [t.screenX(), t.out().pagerPosition];
    expect(before[1]).toBeLessThan(0.95);
    t.engine.setItems(9, 1);
    expect(t.screenX()).toBeCloseTo(before[0]!, 3);
    expect(t.out().pagerPosition).toBeCloseTo(before[1]!, 5);
  });

  it('ignores the fingers on a photo that was replaced until they lift', () => {
    const t = makeEngine({ index: 1 });
    t.pinch([195, 422], 100, 200, 300);
    t.settle();
    t.drag([100, 422], [370, 422], 300, { release: false });
    t.down(2, [200, 600]);
    t.engine.setItems(5, 1, true);
    t.up(1, [370, 422]);
    t.now += 8;
    t.move([[2, [230, 600]]]);
    expect(t.out().pagerPosition).toBe(1);
    expect(t.page()).toMatchObject({ scale: 1, translateX: 0 });
    t.release();
    t.drag([300, 422], [100, 422], 200);
    t.settle();
    expect(t.out().currentIndex).toBe(2);
  });

  it('does not move a zoomed photo when the page it was pulling in leaves the list', () => {
    const t = makeEngine({ index: 1 });
    t.pinch([195, 422], 100, 200, 300);
    t.settle();
    t.drag([380, 422], [100, 422], 300, { release: false });
    expect(t.out().pagerPosition).toBeGreaterThan(1.1);
    const before = t.screenX();
    t.engine.setItems(2, 1);
    expect(t.screenX()).toBeCloseTo(before, 1);
    expect(t.out().pagerPosition).toBe(1);
    t.release();
    t.settle();
    expect(t.page().translateX).toBeCloseTo(-390, 1);
  });

  it('keeps a zoomed photo in place on its way out when the list changes during a close', () => {
    const t = makeEngine({ index: 2 });
    t.doubleTap([195, 422]);
    t.settle();
    t.engine.command(Command.Next, 0, t.now / 1000);
    t.advance(50);
    t.engine.command(Command.Close, 0, t.now / 1000);
    const before = t.page(2);
    expect(before.scale).toBeGreaterThan(2);
    t.engine.setItems(6, 3);
    expect(t.page(2)).toEqual(before);
  });

  it.each<[string, number, number, number]>([
    ['the photo it leaves is removed', 2, 1, 1],
    ['photos are added in front', 5, 4, 4],
  ])('reports a page turn once when %s', (_, count, index, landed) => {
    const t = makeEngine({ index: 1, items: Array(3).fill([4000, 3000]) });
    t.engine.command(Command.Next, 0, 0);
    t.advance(60);
    t.engine.setItems(count, index);
    expect(t.eventsOf(EventType.IndexChanged)).toHaveLength(0);
    t.settle();
    expect(t.eventsOf(EventType.IndexChanged)).toEqual([
      expect.objectContaining({ index: landed }),
    ]);
  });

  it('reports only the new photo when the list shrinks under a pinch', () => {
    const t = makeEngine({ index: 4 });
    t.pinch([195, 422], 100, 150, 100, { release: false });
    t.engine.setItems(3, 1, true);
    expect(t.eventsOf(EventType.IndexChanged)).toEqual([
      expect.objectContaining({ index: 1 }),
    ]);
  });

  it.each([5, 9])(
    'keeps a photo that a pinch left past its edge when the list has %i photos',
    (count) => {
      const t = makeEngine({ index: 2 });
      t.pinch([195, 422], 100, 200, 300, { release: false, pan: [265, 0] });
      t.up(2, [560, 422]);
      const before = t.screenX();
      expect(before).toBeGreaterThan(60);
      t.engine.setItems(count, 2);
      expect(t.screenX()).toBeCloseTo(before, 1);
      for (let i = 1; i <= 15; i++) {
        t.now += 8;
        t.move([[1, [360 + i * 10, 422]]]);
      }
      expect(t.out().pagerPosition).toBe(2);
      t.up(1, [510, 422]);
      t.settle();
      expect(t.out().currentIndex).toBe(2);
    }
  );

  it('sends no zoom event for a photo that left the list', () => {
    const t = makeEngine({ index: 2, items: Array(3).fill([4000, 3000]) });
    t.doubleTap([195, 422]);
    t.settle();
    t.events.length = 0;
    t.engine.command(Command.Previous, 0, t.now / 1000);
    t.advance(50);
    t.engine.setItems(2, 1);
    t.settle();
    expect(t.events.map((event) => [event.type, event.index])).toEqual([
      [EventType.IndexChanged, 1],
    ]);
  });

  it('shows new photos at fit after the list emptied under a pinch', () => {
    const t = makeEngine({ items: [[0, 0]] });
    t.pinch([195, 422], 200, 170, 300, { release: false });
    t.engine.setItems(0, 0);
    t.release();
    t.engine.setItems(3, 0);
    t.settle();
    expect(t.page().scale).toBe(1);
    expect(t.out().dismissProgress).toBe(0);
  });

  it('zooms again after the list emptied during a page turn', () => {
    const t = makeEngine({ index: 1, items: Array(2).fill([4000, 3000]) });
    t.engine.command(Command.Previous, 0, 0);
    t.advance(50);
    t.engine.setItems(1, 0);
    t.engine.setItems(0, 0);
    t.engine.setItems(2, 0);
    t.settle();
    t.pinch([195, 422], 100, 200, 300);
    t.settle();
    expect(t.page().scale).toBeCloseTo(2, 2);
  });

  it('starts a photo at fit when it replaces the one a page turn led to', () => {
    const t = makeEngine();
    t.drag([195, 322], [195, 522], 400, { holdMs: 100 });
    t.engine.command(Command.Next, 0, t.now / 1000);
    t.advance(30);
    t.engine.setItems(5, 1, true);
    expect(t.page()).toMatchObject({ index: 1, scale: 1, translateX: 0 });
    expect(t.out().dismissProgress).toBe(0);
  });

  it('opens the photo that a new list points at after a close', () => {
    const t = makeEngine({
      index: 1,
      items: [
        [4000, 3000],
        [4000, 2000],
        [4000, 3000],
        [3000, 4000],
      ],
    });
    t.engine.command(Command.Close, 0, 0);
    t.settle();
    t.engine.setItems(5, 3);
    t.engine.openWithoutTrigger(t.now / 1000);
    t.settle();
    expect(t.out().currentIndex).toBe(3);
    expect(t.engine.fitInfo(3).fit.height).toBeCloseTo(520, 1);
  });

  it('finishes a page turn when photos are added during it', () => {
    const t = makeEngine();
    t.drag([350, 422], [150, 422], 200);
    t.advance(50);
    const before = t.out().pagerPosition;
    t.engine.setItems(9, t.out().currentIndex);
    expect(t.out().pagerPosition).toBeCloseTo(before, 5);
    expect(t.eventsOf(EventType.IndexChanged)).toHaveLength(0);
    t.settle();
    expect(t.eventsOf(EventType.IndexChanged)).toEqual([
      expect.objectContaining({ index: 1 }),
    ]);
  });

  it('zooms the page that arrives when the one it replaces left the list', () => {
    const t = makeEngine({ index: 1 });
    t.engine.command(Command.Previous, 0, 0);
    t.advance(50);
    t.engine.setItems(1, 0);
    t.settle();
    t.pinch([195, 422], 100, 200, 300);
    t.settle();
    expect(t.page().scale).toBeCloseTo(2, 2);
  });

  it('jumps to its page when every photo on screen left the list', () => {
    const t = makeEngine({ index: 4 });
    for (let i = 0; i < 4; i++) t.engine.command(Command.Previous, 0, 0);
    t.advance(30);
    t.engine.setItems(2, 0);
    expect(t.out().pagerPosition).toBe(0);
    expect(t.eventsOf(EventType.IndexChanged)).toEqual([
      expect.objectContaining({ index: 0 }),
    ]);
    t.pinch([195, 422], 100, 200, 300);
    t.settle();
    expect(t.page().scale).toBeCloseTo(2, 2);
    expect(t.eventsOf(EventType.IndexChanged)).toHaveLength(1);
  });

  it('stays on a zoomed photo when others are added or removed before it', () => {
    const t = makeEngine({
      index: 2,
      items: [
        [4000, 3000],
        [4000, 3000],
        [3000, 4000],
        [4000, 3000],
      ],
    });
    t.pinch([195, 422], 100, 200, 300);
    t.settle();
    t.drag([200, 422], [170, 422], 100, { release: false });
    const before = t.page();
    t.engine.setItems(6, 4);
    expect(t.page()).toEqual({ ...before, index: 4 });
    t.engine.setItems(3, 1);
    expect(t.page()).toEqual({ ...before, index: 1 });
    t.now += 8;
    t.move([[1, [160, 422]]]);
    expect(t.page().translateX).toBeCloseTo(before.translateX - 10, 1);
    expect(
      t.eventsOf(EventType.IndexChanged).map((event) => event.index)
    ).toEqual([4, 1]);
  });

  it('keeps a page drag under the finger across a rotation', () => {
    const t = makeEngine({ index: 1 });
    t.drag([300, 422], [200, 422], 200, { release: false });
    const before = t.out().pagerPosition;
    t.setViewport(844, 390);
    t.now += 8;
    t.move([[1, [199, 422]]]);
    expect(t.out().pagerPosition).toBeCloseTo(before + 1 / 864, 3);
  });

  it('sends ZoomSettled when a size arrives during a zoom animation', () => {
    const t = makeEngine({ items: [[0, 0]] });
    t.doubleTap([195, 422]);
    t.advance(50);
    t.engine.setItemSize(0, 4000, 3000);
    t.settle();
    expect(t.page().scale).toBeCloseTo(2.5, 2);
    expect(t.eventsOf(EventType.ZoomSettled)).toHaveLength(1);
  });

  it('keeps the zoomed spot in place when the photo size arrives', () => {
    const t = makeEngine({ items: [[0, 0]] });
    t.pinch([195, 422], 60, 300, 300);
    t.settle();
    t.drag([195, 500], [150, 420], 300, { holdMs: 100 });
    t.settle();
    // The photo was drawn inside the full page, 275.75 points from its top.
    const { scale, translateX, translateY } = t.page();
    const top = translateY + 275.75 * scale;
    expect(Math.abs(top + 146.25 * scale - 422)).toBeGreaterThan(50);
    t.engine.setItemSize(0, 4000, 3000);
    expect(t.page().scale).toBeCloseTo(scale, 3);
    expect(t.page().translateX).toBeCloseTo(translateX, 1);
    expect(t.page().translateY).toBeCloseTo(top, 1);
  });

  it('keeps a pinch going when the photo size arrives', () => {
    const t = makeEngine({ items: [[0, 0]] });
    t.pinch([195, 422], 100, 150, 200, { release: false });
    t.engine.setItemSize(0, 4000, 3000);
    const before = t.page();
    expect(before.scale).toBeCloseTo(1.5, 2);
    t.now += 8;
    t.move([
      [1, [195 - 76, 422]],
      [2, [195 + 76, 422]],
    ]);
    expect(Math.abs(t.page().scale - before.scale)).toBeLessThan(0.05);
    t.now += 8;
    t.move([
      [1, [195 - 112.5, 422]],
      [2, [195 + 112.5, 422]],
    ]);
    expect(t.page().scale).toBeCloseTo(2.25, 1);
  });

  it('keeps a pan going when the photo size arrives', () => {
    const t = makeEngine({ items: [[0, 0]] });
    t.pinch([195, 422], 100, 250, 200);
    t.settle();
    t.drag([200, 422], [230, 422], 100, { release: false });
    t.engine.setItemSize(0, 4000, 3000);
    const before = t.page().translateX;
    t.now += 8;
    t.move([[1, [250, 422]]]);
    expect(t.page().translateX).toBeCloseTo(before + 20, 0);
  });

  it.each<[string, number, (t: TestEngine) => void, number]>([
    ['left', 1, (t) => t.engine.setItemSize(1, 4000, 3000), 410],
    ['right', -1, (t) => t.engine.setItemSize(1, 4000, 3000), 410],
    ['left', 1, (t) => t.setViewport(844, 390), 864],
  ])(
    'keeps a photo pushed past its %s edge when its box changes',
    (_, side, change, stride) => {
      const t = makeEngine({
        index: 1,
        items: [
          [4000, 3000],
          [1000, 4000],
          [4000, 3000],
        ],
      });
      t.pinch([195, 422], 100, 380, 300);
      t.settle();
      const drag: [Point, Point] = [
        [190 - 180 * side, 300],
        [190 + 180 * side, 300],
      ];
      t.drag(...drag, 300, { release: false });
      const pushed = () => (1 - t.out().pagerPosition) * side;
      const before = pushed();
      expect(before).toBeGreaterThan(0.1);
      change(t);
      expect(pushed()).toBeCloseTo(before, 4);
      const x = t.page().translateX;
      t.now += 8;
      t.move([[1, [190 + 170 * side, 300]]]);
      expect(pushed()).toBeCloseTo(before - 10 / stride, 4);
      expect(t.page().translateX).toBeCloseTo(x, 3);
    }
  );

  it('keeps a one-finger zoom going when the photo size arrives', () => {
    const t = makeEngine({ items: [[0, 0]] });
    t.tap([195, 422]);
    t.advance(60);
    t.drag([195, 422], [195, 482], 200, { release: false });
    t.engine.setItemSize(0, 4000, 3000);
    const before = t.page().scale;
    t.now += 8;
    t.move([[1, [195, 512]]]);
    expect(t.page().scale).toBeCloseTo(before * Math.exp(30 * 0.008), 1);
  });

  it('keeps a one-finger zoom around the tapped point when the photo size arrives', () => {
    const t = makeEngine({ items: [[0, 0]] });
    t.tap([195, 422]);
    t.advance(60);
    t.down(1, [195, 422]);
    t.move([[1, [195, 434]]]);
    t.move([[1, [195, 494]]]);
    t.engine.setItemSize(0, 4000, 3000);
    const before = t.page();
    const tapped = (422 - before.translateY) / before.scale;
    t.move([[1, [195, 524]]]);
    const { scale, translateY } = t.page();
    expect(scale).toBeGreaterThan(before.scale);
    expect(translateY + tapped * scale).toBeCloseTo(422, 2);
  });
});
