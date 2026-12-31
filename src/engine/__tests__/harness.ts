import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { traced } from './trace';
import { Engine } from '../Engine';
import { ViewerCore } from '../ViewerCore';
import { loadEngineModuleSync, type EngineModule } from '../wasm';
import {
  Command,
  Platform,
  PointerPhase,
  type EngineConfig,
  type EngineEvent,
  type EngineOutput,
  type EventType,
  type PageBox,
  type PageTransform,
  type Position,
  type Rect,
  type ShellFrame,
  type Size,
  type Thumbnail,
  type TriggerRect,
} from '../types';

export type Point = [number, number];

/** A thumbnail to open from and close onto. */
export const THUMBNAIL: TriggerRect = {
  drawn: { x: 20, y: 100, width: 120, height: 90 },
  clip: { x: 20, y: 100, width: 120, height: 90 },
  cornerRadius: 12,
};

/** Where a photo of 4000x3000 fits on the screen of makeCore, and its whole page. */
export const FIT: Rect = { x: 0, y: 275.75, width: 390, height: 292.5 };
export const PAGE: Rect = { x: 0, y: 0, width: 390, height: 844 };
export const NOWHERE: Rect = { x: 0, y: 0, width: 0, height: 0 };

/** The picture of a square thumbnail on the screen. */
export const SQUARE: Rect = { x: 20, y: 100, width: 96, height: 96 };

/** A thumbnail as a shell measures it. All of its picture shows unless visible says less. */
export function thumbnail(picture: Rect, visible = picture): Thumbnail {
  return { picture, visible, cornerRadius: 12 };
}

const WASM_PATH = join(__dirname, '../../../cpp/engine/build/wasm/engine.wasm');
const TRACES_PATH = join(__dirname, '../../../cpp/engine/build/traces');

/** Test files without a trace. budget measures time. */
const UNTRACED = ['budget'];

const testFile = basename(expect.getState().testPath!, '.test.ts');
const recording =
  process.env.ENGINE_TRACES === '1' && !UNTRACED.includes(testFile);
const trace: string[] = [];

let cachedModule: EngineModule | undefined;
let recordedModule: EngineModule | undefined;
const live: Engine[] = [];

/** The engine module, loaded once per test file. */
export function testModule(): EngineModule {
  if (!cachedModule) {
    cachedModule = loadEngineModuleSync(readFileSync(WASM_PATH));
  }
  return cachedModule;
}

/** The module of makeEngine and makeCore. With ENGINE_TRACES=1 it records its calls, and scripts/replay-engine.sh replays them. */
function engineModule(): EngineModule {
  if (!recording) return testModule();
  recordedModule ??= traced(testModule(), (line) => trace.push(line));
  return recordedModule;
}

afterAll(() => {
  if (trace.length === 0) return;
  mkdirSync(TRACES_PATH, { recursive: true });
  writeFileSync(
    join(TRACES_PATH, `${testFile}.trace`),
    `${trace.join('\n')}\n`
  );
});

/** Frees every engine made so far. A test that makes hundreds calls it, because the module has 4 MB. */
export function freeEngines(): void {
  for (const engine of live.splice(0)) engine.destroy();
}

afterEach(freeEngines);

export interface EngineOptions {
  platform?: Platform;
  width?: number;
  height?: number;
  items?: Array<[number, number]>;
  index?: number;
  config?: Partial<EngineConfig>;
  rtl?: boolean;
}

const DEFAULT_ITEMS: Array<[number, number]> = Array.from({ length: 5 }, () => [
  4000, 3000,
]);

/** The longest time between landing and the start of a gesture: more than the release velocity looks back on, far less than a long press. */
const MAX_LEAD_MS = 100;

export function makeEngine(options: EngineOptions = {}): TestEngine {
  const platform = options.platform ?? Platform.IOS;
  const engine = new Engine(engineModule(), platform);
  live.push(engine);
  if (options.config) engine.setConfig(options.config);
  const width = options.width ?? 390;
  const height = options.height ?? 844;
  engine.setViewport(width, height);
  engine.setLayoutDirection(options.rtl ?? false);
  const items = options.items ?? DEFAULT_ITEMS;
  engine.setItems(items.length, options.index ?? 0);
  items.forEach(([w, h], i) => engine.setItemSize(i, w, h));
  const slop =
    options.config?.touchSlop ?? (platform === Platform.Android ? 8 : 10);
  return new TestEngine(engine, width, height, slop);
}

export interface CoreOptions {
  count?: number;
  index?: number;
  rtl?: boolean;
  /** The sizes of the first photos, 0 while unknown. The others have 4000x3000. */
  sizes?: Array<[number, number]>;
  /** The photos that are custom pages, which fill theirs. */
  fills?: number[];
  /** The pages React has mounted, all of them by default. */
  mounted?: number[];
  /** Whether the viewer is open and rests, as it is by default. */
  open?: boolean;
}

/** A viewer on a 390x844 screen, with pages that React has laid out for it. The page of photo i has the id 100 + i. */
export function makeCore({
  count = 5,
  index = 0,
  rtl = false,
  sizes = [],
  fills = [],
  mounted = Array.from({ length: count }, (_, i) => i),
  open = true,
}: CoreOptions = {}): TestCore {
  const viewer = new ViewerCore(engineModule());
  live.push(viewer.engine);
  const core = new TestCore(viewer, rtl, [...sizes], fills);
  core.setViewport(390, 844);
  core.edit(
    count,
    mounted.map((i) => [100 + i, i]),
    { focus: index }
  );
  if (open) viewer.engine.openAtOnce();
  viewer.engine.drainEvents();
  return core;
}

export interface CommitOptions {
  /** The photo React names, the current one by default. */
  focus?: number;
  /** Sizes that have become known. Photo i has the id 100 + i. */
  sizes?: Record<number, [number, number]>;
}

/** The pages of a makeCore with five photos. */
export const ALL: Array<[id: number, index: number]> = [0, 1, 2, 3, 4].map(
  (i) => [100 + i, i]
);

/** Pages from the number of each photo to its index. */
export function pagesOf(
  indexes: Record<number, number>
): Array<[id: number, index: number]> {
  return Object.entries(indexes).map(([id, index]) => [Number(id), index]);
}

export function secondsOf(core: TestCore): number {
  return core.touches.now / 1000;
}

/** The time from one frame to the next, in milliseconds. */
export const FRAME = 1000 / 120;

/** Runs frames until nothing moves and returns them all, with the one that shows now first. */
export function play(core: TestCore): ShellFrame[] {
  const frames = [core.frame()];
  while (core.touches.frame()) {
    frames.push(core.frame());
    core.touches.now += FRAME;
  }
  return [...frames, core.frame()];
}

/** Where content shows on its page, for the rect React laid it out at. */
export function shownAt(box: PageBox, laidOut: Rect): Rect {
  return {
    x: box.x + (laidOut.x - box.bounds.x) * box.scaleX,
    y: box.y + (laidOut.y - box.bounds.y) * box.scaleY,
    width: laidOut.width * box.scaleX,
    height: laidOut.height * box.scaleY,
  };
}

export function expectRect(actual: Rect, expected: Rect): void {
  for (const side of ['x', 'y', 'width', 'height'] as const) {
    expect(actual[side]).toBeCloseTo(expected[side], 2);
  }
}

/** Every number in a value, however deep. */
export function numbersOf(value: unknown): number[] {
  if (typeof value === 'number') return [value];
  if (typeof value !== 'object' || value === null) return [];
  return Object.values(value).flatMap(numbersOf);
}

/** Where React lays a photo out: contained in the page, or over all of it while its size is unknown. */
function fitRect(page: Size, photo: Size): Rect {
  if (photo.width === 0 || photo.height === 0) return { x: 0, y: 0, ...page };
  const scale = Math.min(page.width / photo.width, page.height / photo.height);
  const width = photo.width * scale;
  const height = photo.height * scale;
  return {
    x: (page.width - width) / 2,
    y: (page.height - height) / 2,
    width,
    height,
  };
}

/** Numbers from 0 to 1, the same ones for the same seed. */
export function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32;
    return state / 2 ** 32;
  };
}

function lerp(a: number, b: number, f: number): number {
  return a + (b - a) * f;
}

/** Drives an engine with synthetic touches on a virtual clock in milliseconds. */
export class TestEngine {
  now = 0;
  readonly events: EngineEvent[] = [];
  private readonly active = new Map<number, Point>();

  constructor(
    readonly engine: Engine,
    public width: number,
    public height: number,
    private readonly slop: number
  ) {}

  /** Runs one frame at the current time and collects its events. */
  frame(): boolean {
    const more = this.engine.frame(this.now / 1000);
    this.drain();
    return more;
  }

  advance(ms: number, hz = 120): void {
    const step = 1000 / hz;
    const end = this.now + ms;
    while (this.now < end - 1e-9) {
      this.now = Math.min(end, this.now + step);
      this.frame();
    }
  }

  /** Runs frames until done says so, and throws when it has not after maxMs. */
  advanceUntil(done: () => boolean, maxMs = 1000): void {
    const end = this.now + maxMs;
    while (!done()) {
      if (this.now >= end) throw new Error(`not reached in ${maxMs} ms`);
      this.advance(1000 / 120);
    }
  }

  /** Runs frames until the engine rests, and throws when it is still moving after maxMs. */
  settle(maxMs = 3000): void {
    const end = this.now + maxMs;
    while (this.frame()) {
      if (this.now >= end) {
        throw new Error(`still animating after ${maxMs} ms`);
      }
      this.now = Math.min(end, this.now + 1000 / 120);
    }
  }

  down(id: number, p: Point): void {
    this.active.set(id, p);
    this.send(PointerPhase.Down, [[id, p]]);
  }

  move(points: Array<[number, Point]>): void {
    for (const [id, p] of points) this.active.set(id, p);
    this.send(PointerPhase.Move, [...this.active.entries()]);
    this.frame();
  }

  up(id: number, p: Point): void {
    this.active.delete(id);
    this.send(PointerPhase.Up, [[id, p]]);
  }

  cancel(): void {
    const all = [...this.active.entries()];
    this.active.clear();
    this.send(PointerPhase.Cancel, all);
  }

  /** Lifts every active pointer at its last position. */
  release(): void {
    for (const [id, p] of [...this.active.entries()]) this.up(id, p);
  }

  /** Moves one finger between two points. The engine claims it at the first one. */
  drag(
    from: Point,
    to: Point,
    ms: number,
    { release = true, holdMs = 0, id = 1, hz = 120 } = {}
  ): void {
    this.follow(
      (f) => [[id, [lerp(from[0], to[0], f), lerp(from[1], to[1], f)]]],
      ms,
      hz
    );
    if (holdMs > 0) this.advance(holdMs, hz);
    if (release) this.up(id, to);
  }

  /** Pointer 1 sits at center - distance / 2 and pointer 2 at center + distance / 2 on the x axis. The engine claims them at the first distance. */
  pinch(
    center: Point,
    fromDistance: number,
    toDistance: number,
    ms: number,
    {
      release = true,
      pan = [0, 0] as Point,
      hz = 120,
    }: { release?: boolean; pan?: Point; hz?: number } = {}
  ): void {
    const [cx, cy] = center;
    this.follow(
      (f) => {
        const d = lerp(fromDistance, toDistance, f);
        const x = cx + pan[0] * f;
        const y = cy + pan[1] * f;
        return [
          [1, [x - d / 2, y]],
          [2, [x + d / 2, y]],
        ];
      },
      ms,
      hz
    );
    if (release) this.release();
  }

  tap(p: Point): void {
    this.down(1, p);
    this.advance(30);
    this.up(1, p);
  }

  doubleTap(p: Point): void {
    this.tap(p);
    this.advance(100);
    this.tap(p);
  }

  setViewport(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.engine.setViewport(width, height);
  }

  out(): EngineOutput {
    return this.engine.output();
  }

  /** The transform of a mounted page, the current one by default. */
  page(index?: number): PageTransform {
    const out = this.out();
    const wanted = index ?? out.currentIndex;
    const found = out.pages
      .slice(0, out.mountedCount)
      .find((p) => p.index === wanted);
    if (!found) throw new Error(`page ${wanted} is not mounted`);
    return { ...found };
  }

  /** Where the current page starts on screen in a left-to-right layout, strip offset included. */
  screenX(): number {
    const { currentIndex, pagerPosition } = this.out();
    const strip = (currentIndex - pagerPosition) * (this.width + 20);
    return this.page().translateX + strip;
  }

  eventsOf(type: EventType): EngineEvent[] {
    this.drain();
    return this.events.filter((e) => e.type === type);
  }

  /** Moves fingers along a path from 0 to 1. They land a little before it, at the same speed, so the engine claims them right at 0. */
  private follow(
    path: (f: number) => Array<[number, Point]>,
    ms: number,
    hz: number
  ): void {
    const start = path(0);
    const end = path(1);
    const way = Math.max(
      ...start.map(([, [x, y]], i) => {
        const [endX, endY] = end[i]![1];
        return Math.hypot(endX - x, endY - y);
      })
    );
    // A claim takes more than the slop. Fingers that go nowhere have no lead.
    const lead = way > 0 ? (this.slop + 1) / way : 0;
    for (const [id, p] of path(-lead)) this.down(id, p);
    if (lead > 0) {
      this.advance(Math.min(MAX_LEAD_MS, ms * lead), hz);
      this.move(start);
    }
    const steps = Math.max(1, Math.round((ms * hz) / 1000));
    for (let i = 1; i <= steps; i++) {
      this.now += ms / steps;
      this.move(path(i / steps));
    }
  }

  private send(phase: PointerPhase, points: Array<[number, Point]>): void {
    this.engine.pointer(
      phase,
      points.map(([id, [x, y]]) => ({ id, x, y, time: this.now / 1000 }))
    );
    this.drain();
  }

  /** Collects the events that came since the last one. */
  drain(): void {
    this.events.push(...this.engine.drainEvents());
  }
}

/** A ViewerCore with React's commits and with touches. */
export class TestCore {
  readonly engine: Engine;
  /** Touches and time on the same engine. */
  readonly touches: TestEngine;
  private readonly last = {
    revision: 0,
    listRevision: 0,
    jumpRevision: 0,
    jumpAnimated: false,
  };
  private pages: Array<[id: number, index: number]> = [];
  private count = 0;

  constructor(
    readonly viewer: ViewerCore,
    private readonly rtl: boolean,
    private readonly sizes: Array<[number, number]>,
    private readonly fills: number[]
  ) {
    this.engine = viewer.engine;
    this.touches = new TestEngine(viewer.engine, 0, 0, 10);
  }

  /** Changes the screen. What React laid out stays as it is until the next sync. */
  setViewport(width: number, height: number): void {
    this.touches.width = width;
    this.touches.height = height;
    this.viewer.setViewport(width, height, this.rtl);
  }

  /** A React commit with a new list, which can come with a jump to the photo at focus. */
  edit(
    count: number,
    pages: Array<[id: number, index: number]>,
    { jump, ...options }: CommitOptions & { jump?: 'animated' | 'instant' } = {}
  ): void {
    this.last.revision++;
    this.last.listRevision = this.last.revision;
    if (jump) {
      this.last.jumpRevision = this.last.revision;
      this.last.jumpAnimated = jump === 'animated';
    }
    this.sync(count, pages, options);
  }

  /** A React commit that only asks for an animated jump. The list is the same, whichever pages it has mounted. */
  goTo(focus: number, pages: Array<[id: number, index: number]>): void {
    this.last.revision++;
    this.last.jumpRevision = this.last.revision;
    this.last.jumpAnimated = true;
    this.sync(this.count, pages, { focus });
  }

  /** A React commit with the last revision, and these pages mounted. They are laid out for the current screen. */
  sync(
    count: number,
    pages: Array<[id: number, index: number]>,
    { focus = this.currentIndexIn(pages), sizes = {} }: CommitOptions = {}
  ): void {
    const { width, height } = this.touches;
    Object.assign(this.sizes, sizes);
    this.pages = pages;
    this.count = count;
    this.viewer.syncPages(
      { ...this.last, itemCount: count, focusIndex: focus },
      pages.map(([id, index]) => {
        const fillsPage = this.fills.includes(id - 100);
        const known = this.sizes[id - 100] ?? [4000, 3000];
        const [w, h] = fillsPage ? [0, 0] : known;
        const content = { width: w, height: h };
        const contentFrame = fitRect({ width, height }, content);
        return { id, index, content, zoomable: true, fillsPage, contentFrame };
      }),
      this.touches.now / 1000
    );
  }

  takePosition(): Position | null {
    return this.viewer.takePosition();
  }

  revision(): number {
    return this.viewer.revision();
  }

  openFrom(from: Thumbnail, seconds: number): void {
    this.viewer.openFrom(from, seconds);
  }

  /** Asks for the close and says where it lands. */
  closeInto(target: Thumbnail | null): void {
    this.engine.command(Command.Close, 0, secondsOf(this));
    this.viewer.setCloseTarget(target);
  }

  setPicture(index: number, picture: Size): void {
    this.viewer.setPicture(index, picture);
  }

  setDrawn(index: number, size: Size): void {
    this.viewer.setDrawn(index, size);
  }

  pictureRect(index: number): Rect {
    return this.viewer.pictureRect(index);
  }

  /** Pinches a photo at fit to a scale, around the middle of the screen. */
  zoomTo(scale: number): void {
    const { width, height } = this.touches;
    this.touches.pinch([width / 2, height / 2], 100, 100 * scale, 300);
    this.touches.settle();
  }

  frame(): ShellFrame {
    return this.viewer.frame();
  }

  box(index: number): PageBox {
    return this.viewer.box(index);
  }

  eventsOf(type: EventType): EngineEvent[] {
    return this.touches.eventsOf(type);
  }

  /** Where the current photo is among other pages, or its index now when it is not there. */
  private currentIndexIn(pages: Array<[id: number, index: number]>): number {
    const { currentIndex } = this.engine.output();
    const current = this.pages.find(([, index]) => index === currentIndex);
    const page = pages.find(([id]) => id === current?.[0]);
    return page?.[1] ?? currentIndex;
  }
}
