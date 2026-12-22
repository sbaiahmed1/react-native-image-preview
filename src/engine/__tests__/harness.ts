import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Engine } from '../Engine';
import { loadEngineModuleSync, type EngineModule } from '../wasm';
import {
  Platform,
  PointerPhase,
  type EngineConfig,
  type EngineEvent,
  type EngineOutput,
  type EventType,
  type PageTransform,
  type TriggerRect,
} from '../types';

export type Point = [number, number];

/** A thumbnail to open from and close onto. */
export const THUMBNAIL: TriggerRect = {
  drawn: { x: 20, y: 100, width: 120, height: 90 },
  clip: { x: 20, y: 100, width: 120, height: 90 },
  cornerRadius: 12,
};

const WASM_PATH = join(__dirname, '../../../cpp/engine/build/wasm/engine.wasm');

let cachedModule: EngineModule | undefined;
const live: Engine[] = [];

/** The engine module, loaded once per test file. */
export function testModule(): EngineModule {
  if (!cachedModule) {
    cachedModule = loadEngineModuleSync(readFileSync(WASM_PATH));
  }
  return cachedModule;
}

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

export function makeEngine(options: EngineOptions = {}): TestEngine {
  const engine = new Engine(testModule(), options.platform ?? Platform.IOS);
  live.push(engine);
  if (options.config) engine.setConfig(options.config);
  const width = options.width ?? 390;
  const height = options.height ?? 844;
  engine.setViewport(width, height);
  engine.setLayoutDirection(options.rtl ?? false);
  const items = options.items ?? DEFAULT_ITEMS;
  engine.setItems(items.length, options.index ?? 0);
  items.forEach(([w, h], i) => engine.setItemSize(i, w, h));
  return new TestEngine(engine, width, height);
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
    public height: number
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

  drag(
    from: Point,
    to: Point,
    ms: number,
    { release = true, holdMs = 0, id = 1, hz = 120 } = {}
  ): void {
    this.down(id, from);
    const steps = Math.max(1, Math.round((ms * hz) / 1000));
    for (let i = 1; i <= steps; i++) {
      this.now += ms / steps;
      const f = i / steps;
      this.move([[id, [lerp(from[0], to[0], f), lerp(from[1], to[1], f)]]]);
    }
    if (holdMs > 0) this.advance(holdMs, hz);
    if (release) this.up(id, to);
  }

  /** Pointer 1 sits at center - distance / 2 and pointer 2 at center + distance / 2 on the x axis. */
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
    this.down(1, [cx - fromDistance / 2, cy]);
    this.down(2, [cx + fromDistance / 2, cy]);
    const steps = Math.max(1, Math.round((ms * hz) / 1000));
    for (let i = 1; i <= steps; i++) {
      this.now += ms / steps;
      const f = i / steps;
      const d = lerp(fromDistance, toDistance, f);
      const x = cx + pan[0] * f;
      const y = cy + pan[1] * f;
      this.move([
        [1, [x - d / 2, y]],
        [2, [x + d / 2, y]],
      ]);
    }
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

  private send(phase: PointerPhase, points: Array<[number, Point]>): void {
    this.engine.pointer(
      phase,
      points.map(([id, [x, y]]) => ({ id, x, y, time: this.now / 1000 }))
    );
    this.drain();
  }

  private drain(): void {
    this.events.push(...this.engine.drainEvents());
  }
}
