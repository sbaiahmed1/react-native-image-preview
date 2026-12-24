import { fitRect } from '../layout';
import { random, testModule } from '../../engine/__tests__/harness';
import { Engine } from '../../engine/Engine';
import type { Size } from '../../engine/types';

// makeEngine would record a trace over the one of the engine's own layout tests.
const engine = new Engine(testModule());
engine.setItems(1, 0);

afterAll(() => engine.destroy());

/** How far a side of the rect is from the engine's, at most. */
function offBy(page: Size, content: Size | null): number {
  engine.setViewport(page.width, page.height);
  engine.setItemSize(0, content?.width ?? 0, content?.height ?? 0);
  const { fit } = engine.fitInfo(0);
  const rect = fitRect(page, content);
  return Math.max(
    Math.abs(rect.x - fit.x),
    Math.abs(rect.y - fit.y),
    Math.abs(rect.width - fit.width),
    Math.abs(rect.height - fit.height)
  );
}

it('puts a photo of any size where the engine does, on a page of any size', () => {
  const r = random(1);
  const sizeUpTo = (most: number): Size => ({
    width: 1 + r() * most,
    height: 1 + r() * most,
  });
  for (let i = 0; i < 200; i++) {
    const page = sizeUpTo(1400);
    expect(offBy(page, sizeUpTo(12000))).toBeLessThan(0.01);
    expect(offBy(page, null)).toBeLessThan(0.01);
  }
});

it.each([
  [0, 0],
  [-1, 300],
  [Number.NaN, 300],
  [300, Infinity],
])('takes the whole page for a size of %p x %p', (width, height) => {
  const page = { width: 390, height: 844 };
  expect(fitRect(page, { width, height })).toEqual({ x: 0, y: 0, ...page });
  expect(offBy(page, { width, height })).toBe(0);
});
