import { makeEngine, type Point, type TestEngine } from './harness';
import { EventType } from '../types';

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

  it('keeps a page drag under the finger across a rotation', () => {
    const t = makeEngine({ index: 1 });
    t.drag([300, 422], [200, 422], 200, { release: false });
    const before = t.out().pagerPosition;
    t.setViewport(844, 390);
    t.now += 8;
    t.move([[1, [199, 422]]]);
    expect(t.out().pagerPosition).toBeCloseTo(before + 1 / 864, 3);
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
});
