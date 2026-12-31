import { SQUARE, testModule, THUMBNAIL, thumbnail } from './harness';
import { traced } from './trace';
import { Engine } from '../Engine';
import { ViewerCore } from '../ViewerCore';
import type { EngineModule } from '../wasm';
import {
  Command,
  Platform,
  PointerPhase,
  type Commit,
  type EngineOutput,
  type MountedPage,
  type ShellFrame,
} from '../types';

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

/** The frame in the order of the C++ struct. */
function wordsOfFrame(f: ShellFrame): number[] {
  return [
    f.currentIndex,
    f.pageCount,
    ...f.pages.flatMap((p) => [
      p.index,
      p.pageX,
      p.bounds.x,
      p.bounds.y,
      p.bounds.width,
      p.bounds.height,
      p.x,
      p.y,
      p.scaleX,
      p.scaleY,
      p.cornerRadius,
      p.clips ? 1 : 0,
    ]),
    f.backdropOpacity,
    f.chromeOpacity,
    f.contentOpacity,
    f.pagerPosition,
    f.scale,
    f.translateX,
    f.translateY,
    f.dismissProgress,
    f.transitionProgress,
    f.transitionPhase,
    f.claim,
    f.needsFrame ? 1 : 0,
  ];
}

/** A page with a photo that React laid out for another screen. */
function mountedPage(index: number, zoomable = true): MountedPage {
  return {
    id: 100 + index,
    index,
    content: { width: 4000, height: 3000 },
    zoomable,
    fillsPage: index === 4,
    contentFrame: { x: 0.1, y: 1 / 3, width: 300, height: 225 },
  };
}

/** The first commit, with five photos. */
const commitAt = (focusIndex: number): Commit => ({
  revision: 1,
  listRevision: 1,
  itemCount: 5,
  focusIndex,
  jumpRevision: 0,
  jumpAnimated: false,
});

function tracedCore(index: number): { core: ViewerCore; lines: string[] } {
  const lines: string[] = [];
  const core = new ViewerCore(traced(testModule(), (l) => lines.push(l)));
  const pages = [0, 1, 2, 3, 4].map((i) => mountedPage(i));
  core.setViewport(390, 844, true);
  core.syncPages(commitAt(index), pages, 0);
  return { core, lines };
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

  it('writes what a commit says, its time and its pages on the line of its call', () => {
    const { core, lines } = tracedCore(1);
    const before = lines.length;
    const pages = [mountedPage(4), mountedPage(2, false)];
    core.syncPages(commitAt(1), pages, 0.25);
    const list = { revision: 4, listRevision: 3, itemCount: 5 };
    const jump = { focusIndex: 3, jumpRevision: 2, jumpAnimated: true };
    core.syncPages({ ...list, ...jump }, [], 100.123456789);
    const calls = lines.slice(before).filter((l) => l.includes('sync'));
    expect(calls).toEqual([
      '1 core_sync_pages 1 1 5 1 0 0 0.25 104 4 4000 3000 1 1 0.1 0.3333333333333333 300 225 102 2 4000 3000 0 0 0.1 0.3333333333333333 300 225',
      '1 core_sync_pages 4 3 5 3 2 1 100.123456789',
    ]);
  });

  it('writes what every question for the position was answered', () => {
    const { core, lines } = tracedCore(1);
    const answers = () => {
      const before = lines.length;
      const position = core.takePosition();
      return [position, ...lines.slice(before)];
    };
    const call = '1 core_take_position';
    expect(answers()).toEqual([
      { index: 1, revision: 1, settled: true, firstShown: 1, lastShown: 1 },
      call,
      '1 @ 1 1 1 1 1 1',
    ]);
    expect(answers()).toEqual([null, call, '1 @ 0 0 0 0 0 0']);
    core.engine.command(Command.GoTo, 4, 0);
    expect(answers()).toEqual([
      { index: 4, revision: 1, settled: false, firstShown: 1, lastShown: 1 },
      call,
      '1 @ 1 4 1 0 1 1',
    ]);
  });

  it('writes the thumbnails and sizes a shell measured', () => {
    const { core, lines } = tracedCore(1);
    const before = lines.length;
    const visible = { ...SQUARE, y: 1 / 3 };
    core.openFrom(thumbnail(SQUARE, visible), 0.25);
    core.engine.command(Command.Close, 0, 1);
    core.setCloseTarget(thumbnail(SQUARE, visible));
    core.setCloseTarget(null);
    core.setPicture(2, { width: 96, height: 1 / 3 });
    core.setDrawn(3, { width: 1170, height: 1 / 3 });
    const numbers = '20 100 96 96 20 0.3333333333333333 96 96 12';
    const calls = lines.slice(before).filter((l) => l.includes('core_'));
    expect(calls).toEqual([
      `1 core_open_from ${numbers} 0.25`,
      `1 core_set_close_target 1 ${numbers}`,
      '1 core_set_close_target 0 0 0 0 0 0 0 0 0 0',
      '1 core_set_picture 2 96 0.3333333333333333',
      '1 core_set_drawn 3 1170 0.3333333333333333',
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

  it.each<[string, number, (e: Engine) => void, object]>([
    [
      'the open flight of the first photo',
      0,
      (e) => {
        e.openFrom(THUMBNAIL, 0);
        e.frame(0.1);
      },
      { transitionPhase: 1, needsFrame: true },
    ],
    [
      'the open flight of a later photo',
      2,
      (e) => {
        e.openFrom(THUMBNAIL, 0);
        e.frame(0.1);
      },
      { currentIndex: 2, pageCount: 3 },
    ],
    [
      'a close in the middle of a page turn',
      1,
      (e) => {
        e.command(Command.Next, 0, 0);
        e.frame(0.02);
        e.command(Command.Close, 0, 0.02);
        e.setCloseTarget(THUMBNAIL);
        e.frame(0.03);
        e.frame(0.05);
      },
      { currentIndex: 2, transitionPhase: 2 },
    ],
    ['a pinch', 1, pinch, { claim: 1 }],
  ])('writes every word of a frame during %s', (_, index, run, state) => {
    const { core, lines } = tracedCore(index);
    run(core.engine);
    const before = lines.length;
    const frame = core.frame();
    const [call, line, ...others] = lines.slice(before);
    expect(call).toBe('1 core_frame');
    expect(line).toMatch(/^1 # /);
    expect(others).toEqual([]);
    const words = line!.split(' ').slice(2).map(Number);
    expect(words.map(Math.fround)).toEqual(wordsOfFrame(frame));
    expect(frame).toMatchObject(state);
  });

  it('writes a frame again for every read', () => {
    const { core, lines } = tracedCore(1);
    const before = lines.length;
    core.frame();
    core.frame();
    const [first, line, ...second] = lines.slice(before);
    expect(second).toEqual([first, line]);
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
    const shell = tracedCore(1);
    const calls = shell.lines.length;
    shell.core.revision();
    shell.core.pictureRect(0);
    expect(shell.lines).toHaveLength(calls);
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
