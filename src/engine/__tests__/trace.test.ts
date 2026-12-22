import { testModule, THUMBNAIL } from './harness';
import { traced } from './trace';
import { Engine } from '../Engine';
import type { EngineModule } from '../wasm';
import { Command, Platform, PointerPhase, type EngineOutput } from '../types';

function tracedEngine(): { e: Engine; lines: string[] } {
  const lines: string[] = [];
  const e = new Engine(traced(testModule(), (l) => lines.push(l)));
  e.setViewport(390, 844);
  e.setItems(5, 2);
  return { e, lines };
}

/** The output in the order of the C++ struct. */
function wordsOf(o: EngineOutput): number[] {
  return [
    o.pagerPosition,
    o.currentIndex,
    o.mountedCount,
    ...o.pages.flatMap((p) => [p.index, p.scale, p.translateX, p.translateY]),
    o.dismissProgress,
    o.backdropOpacity,
    o.chromeVisibility,
    o.contentOpacity,
    o.transitionPhase,
    o.transitionProgress,
    o.clipRect.x,
    o.clipRect.y,
    o.clipRect.width,
    o.clipRect.height,
    o.cornerRadius,
    o.claim,
    o.needsFrame ? 1 : 0,
  ];
}

/** Starts a pinch and returns what its frames returned. The fingers stay down. */
function pinch(e: Engine, start = 0): boolean[] {
  const fingers = (d: number, time: number) => [
    { id: 1, x: 195 - d, y: 422, time },
    { id: 2, x: 195 + d, y: 422, time },
  ];
  const [left, right] = fingers(50, start);
  e.pointer(PointerPhase.Down, [left!]);
  e.pointer(PointerPhase.Down, [right!]);
  return [1, 2, 3, 4].map((step) => {
    const time = start + step / 120;
    e.pointer(PointerPhase.Move, fingers(50 + step * 11.7, time));
    return e.frame(time);
  });
}

describe('traces', () => {
  it('writes each call, the output it changed and its events', () => {
    const lines: string[] = [];
    const e = new Engine(
      traced(testModule(), (l) => lines.push(l)),
      Platform.IOS
    );
    e.setViewport(390, 844);
    e.setItems(2, 0);
    e.command(Command.JumpTo, 1, 0);
    e.drainEvents();
    e.destroy();
    expect(lines[0]).toBe('1 create 0');
    expect(lines).toContain('1 command 7 1 0');
    expect(lines.filter((l) => l.startsWith('1 ! 1 1 '))).toHaveLength(1);
    expect(lines.at(-1)).toBe('1 destroy');
  });

  it('writes the samples of a pointer call with all their digits', () => {
    const { e, lines } = tracedEngine();
    e.pointer(PointerPhase.Down, [
      { id: 7, x: 0.1, y: 1 / 3, time: 100.12345678901234 },
    ]);
    e.pointer(PointerPhase.Move, [
      { id: 7, x: 10, y: 20.5, time: 101 },
      { id: 8, x: 30, y: 40, time: 101 },
    ]);
    e.pointer(PointerPhase.Cancel, []);
    expect(lines.filter((l) => l.startsWith('1 pointer'))).toEqual([
      '1 pointer 0 7 0.1 0.3333333333333333 100.12345678901234',
      '1 pointer 1 7 10 20.5 101 8 30 40 101',
      '1 pointer 3',
    ]);
  });

  it('writes numbers that read back as the same double', () => {
    const { e, lines } = tracedEngine();
    e.wheel(Number.NaN, Infinity, -Infinity, -0, false, 1e-7);
    expect(lines).toContain('1 wheel NaN Infinity -Infinity -0 0 1e-7');
  });

  it.each<[string, (e: Engine) => void, object]>([
    [
      'an open flight',
      (e) => {
        e.openFrom(THUMBNAIL, 0);
        e.frame(0.1);
      },
      { transitionPhase: 1, needsFrame: true },
    ],
    ['a pinch', pinch, { claim: 1 }],
  ])('writes every word of the output during %s', (_, run, state) => {
    const { e, lines } = tracedEngine();
    run(e);
    const last = lines.filter((l) => l.startsWith('1 = ')).at(-1)!;
    const words = last.split(' ').slice(2).map(Number);
    expect(words.map(Math.fround)).toEqual(wordsOf(e.output()));
    expect(e.output()).toMatchObject(state);
  });

  it('writes the output again only when it changed', () => {
    const { e, lines } = tracedEngine();
    e.frame(0);
    const before = lines.length;
    e.frame(0);
    expect(lines.slice(before)).toEqual(['1 frame 0']);
  });

  it('writes an event once, also when it stays in the queue', () => {
    const { e, lines } = tracedEngine();
    const events = () => lines.filter((l) => l.startsWith('1 ! '));
    e.command(Command.JumpTo, 3, 0);
    e.command(Command.JumpTo, 0, 0);
    e.frame(0);
    expect(events()).toEqual(['1 ! 1 3 0 0 0 0', '1 ! 1 0 0 0 0 0']);
    e.drainEvents();
    expect(lines.at(-1)).toBe('1 clear_events');
    e.command(Command.JumpTo, 1, 0);
    expect(events().slice(2)).toEqual(['1 ! 1 1 0 0 0 0']);
  });

  it('numbers engines in the order they are made', () => {
    const lines: string[] = [];
    const module = traced(testModule(), (l) => lines.push(l));
    const first = new Engine(module);
    const second = new Engine(module, Platform.Android);
    first.frame(0.5);
    first.destroy();
    // The third engine can get the memory of the first one.
    const third = new Engine(module, Platform.Web);
    third.frame(1.5);
    second.frame(2.5);
    expect(lines.filter((l) => !l.includes('='))).toEqual([
      '1 create 0',
      '2 create 1',
      '1 frame 0.5',
      '1 destroy',
      '3 create 2',
      '3 frame 1.5',
      '2 frame 2.5',
    ]);
  });

  it('leaves out calls that only read', () => {
    const { e, lines } = tracedEngine();
    const before = lines.length;
    e.output();
    e.fitInfo(0);
    e.releaseVelocity();
    expect(lines).toHaveLength(before);
  });

  it('does not change what the engine does or returns', () => {
    const run = (module: EngineModule) => {
      const e = new Engine(module, Platform.Android);
      e.setConfig({ zoomSpringResponse: 0.4 });
      e.setViewport(390, 844);
      e.setItems(5, 2);
      e.setItemSize(2, 4000, 3000);
      e.openFrom(THUMBNAIL, 0);
      const flight = [0.1, 0.2, 3].map((time) => e.frame(time));
      const zoom = [pinch(e, 4), e.output(), e.fitInfo(2)];
      e.pointer(PointerPhase.Cancel, []);
      e.command(Command.Next, 0, 5);
      const page = [e.frame(5.1), e.output(), e.drainEvents()];
      e.destroy();
      return { flight, zoom, page };
    };
    const untraced = run(testModule());
    expect(run(traced(testModule(), () => {}))).toEqual(untraced);
    expect(untraced.flight).toEqual([true, true, false]);
  });
});
