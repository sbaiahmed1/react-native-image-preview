import type { EngineExports, EngineModule } from './wasm';
import {
  CONFIG_KEYS,
  Platform,
  type BackPhase,
  type Claim,
  type CloseReason,
  type Command,
  type EngineConfig,
  type EngineEvent,
  type EngineOutput,
  type EventType,
  type FitInfo,
  type Insets,
  type PageTransform,
  type PointerPhase,
  type PointerSample,
  type TransitionPhase,
  type TriggerRect,
} from './types';

const MAX_SAMPLES = 64;
const OUTPUT_WORDS = 28;
const NO_INSETS: Insets = { top: 0, left: 0, bottom: 0, right: 0 };

/** One viewer's gesture and physics engine. Times are in seconds. */
export class Engine {
  private readonly x: EngineExports;
  private handle: number;
  private destroyed = false;
  private readonly outF: Float32Array;
  private readonly outI: Int32Array;

  constructor(module: EngineModule, platform: Platform = Platform.IOS) {
    this.x = module.exports;
    this.handle = this.x.ipv_create(platform);
    const pointer = this.x.ipv_output(this.handle);
    this.outF = new Float32Array(this.x.memory.buffer, pointer, OUTPUT_WORDS);
    this.outI = new Int32Array(this.x.memory.buffer, pointer, OUTPUT_WORDS);
  }

  /** The C++ object in the module's memory. ViewerCore works on the same one. */
  get address(): number {
    return this.h;
  }

  setConfig(config: Partial<EngineConfig>): void {
    for (const key of Object.keys(config) as Array<keyof EngineConfig>) {
      const value = config[key];
      if (value !== undefined) {
        this.x.ipv_set_config(this.h, CONFIG_KEYS[key], value);
      }
    }
  }

  setViewport(width: number, height: number, insets: Insets = NO_INSETS): void {
    this.x.ipv_set_viewport(
      this.h,
      width,
      height,
      insets.top,
      insets.left,
      insets.bottom,
      insets.right
    );
  }

  setLayoutDirection(rtl: boolean): void {
    this.x.ipv_set_rtl(this.h, rtl ? 1 : 0);
  }

  setReduceMotion(reduceMotion: boolean): void {
    this.x.ipv_set_reduce_motion(this.h, reduceMotion ? 1 : 0);
  }

  /** index says where the item at output().currentIndex is now, and it keeps its zoom, gesture or animation. Pass currentReplaced when it is gone, or when another photo on screen left the list or moved by another number. */
  setItems(count: number, index: number, currentReplaced = false): void {
    this.x.ipv_set_items(this.h, count, index, currentReplaced ? 1 : 0);
  }

  setItemSize(index: number, width: number, height: number): void {
    this.x.ipv_set_item_size(this.h, index, width, height);
  }

  setItemZoomable(index: number, zoomable: boolean): void {
    this.x.ipv_set_item_zoomable(this.h, index, zoomable ? 1 : 0);
  }

  pointer(phase: PointerPhase, samples: PointerSample[]): void {
    if (samples.length > MAX_SAMPLES) {
      throw new RangeError(
        `pointer() takes at most ${MAX_SAMPLES} samples per call`
      );
    }
    const scratch = new Float64Array(
      this.x.memory.buffer,
      this.x.ipv_scratch(this.h),
      MAX_SAMPLES * 4
    );
    samples.forEach((s, i) => {
      scratch.set([s.id, s.x, s.y, s.time], i * 4);
    });
    this.x.ipv_pointer(this.h, phase, samples.length);
  }

  childClaimed(claimed: boolean): void {
    this.x.ipv_child_claimed(this.h, claimed ? 1 : 0);
  }

  openFrom(trigger: TriggerRect, time: number): void {
    const { drawn: d, clip: c } = trigger;
    this.x.ipv_open_from(
      this.h,
      d.x,
      d.y,
      d.width,
      d.height,
      c.x,
      c.y,
      c.width,
      c.height,
      trigger.cornerRadius,
      time
    );
  }

  openWithoutTrigger(time: number): void {
    this.x.ipv_open_plain(this.h, time);
  }

  /** Shows the viewer without an animation, also one that has closed. Sends Opened. */
  openAtOnce(): void {
    this.x.ipv_open_at_once(this.h);
  }

  /** Whether the viewer shows, from the start of an opening until Closed. */
  isOpen(): boolean {
    return this.x.ipv_is_open(this.h) !== 0;
  }

  setCloseTarget(target: TriggerRect | null): void {
    if (!target) {
      this.x.ipv_set_close_target(this.h, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      return;
    }
    const { drawn: d, clip: c } = target;
    this.x.ipv_set_close_target(
      this.h,
      1,
      d.x,
      d.y,
      d.width,
      d.height,
      c.x,
      c.y,
      c.width,
      c.height,
      target.cornerRadius
    );
  }

  /** Ends a running close at once, for a viewer that nobody sees. Closed comes without another frame. */
  finishClose(): void {
    this.x.ipv_finish_close(this.h);
  }

  command(command: Command, argument: number, time: number): void {
    this.x.ipv_command(this.h, command, argument, time);
  }

  back(phase: BackPhase, progress: number, time: number): void {
    this.x.ipv_back(this.h, phase, progress, time);
  }

  wheel(
    deltaX: number,
    deltaY: number,
    x: number,
    y: number,
    pinch: boolean,
    time: number
  ): void {
    this.x.ipv_wheel(this.h, deltaX, deltaY, x, y, pinch ? 1 : 0, time);
  }

  /** Advances to the time the next frame shows. Returns whether more frames are needed. */
  frame(time: number): boolean {
    return this.x.ipv_frame(this.h, time) !== 0;
  }

  output(): EngineOutput {
    this.assertAlive();
    const f = this.outF;
    const n = this.outI;
    const pages: PageTransform[] = [0, 1, 2].map((k) => {
      const w = 3 + k * 4;
      return {
        index: n[w]!,
        scale: f[w + 1]!,
        translateX: f[w + 2]!,
        translateY: f[w + 3]!,
      };
    });
    return {
      pagerPosition: f[0]!,
      currentIndex: n[1]!,
      mountedCount: n[2]!,
      pages,
      dismissProgress: f[15]!,
      backdropOpacity: f[16]!,
      chromeVisibility: f[17]!,
      contentOpacity: f[18]!,
      transitionPhase: n[19]! as TransitionPhase,
      transitionProgress: f[20]!,
      clipRect: { x: f[21]!, y: f[22]!, width: f[23]!, height: f[24]! },
      cornerRadius: f[25]!,
      claim: n[26]! as Claim,
      needsFrame: n[27]! !== 0,
    };
  }

  /** Returns the events queued since the last call and clears the queue. */
  drainEvents(): EngineEvent[] {
    const count = this.x.ipv_event_count(this.h);
    const events: EngineEvent[] = [];
    for (let i = 0; i < count; i++) {
      const pointer = this.x.ipv_event_ptr(this.h, i);
      const n = new Int32Array(this.x.memory.buffer, pointer, 6);
      const f = new Float32Array(this.x.memory.buffer, pointer, 6);
      events.push({
        type: n[0]! as EventType,
        index: n[1]!,
        reason: n[2]! as CloseReason,
        value: f[3]!,
        x: f[4]!,
        y: f[5]!,
      });
    }
    this.x.ipv_clear_events(this.h);
    return events;
  }

  fitInfo(index: number): FitInfo {
    const f = new Float32Array(
      this.x.memory.buffer,
      this.x.ipv_fit_info(this.h, index),
      7
    );
    return {
      fit: { x: f[0]!, y: f[1]!, width: f[2]!, height: f[3]! },
      fillScale: f[4]!,
      maxScale: f[5]!,
      doubleTapScale: f[6]!,
    };
  }

  releaseVelocity(): { x: number; y: number } {
    const f = new Float32Array(
      this.x.memory.buffer,
      this.x.ipv_release_velocity(this.h),
      2
    );
    return { x: f[0]!, y: f[1]! };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.x.ipv_destroy(this.handle);
    this.destroyed = true;
  }

  private get h(): number {
    this.assertAlive();
    return this.handle;
  }

  private assertAlive(): void {
    if (this.destroyed) throw new Error('This engine was destroyed');
  }
}
