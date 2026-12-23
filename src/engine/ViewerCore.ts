import { Engine } from './Engine';
import type { EngineExports, EngineModule } from './wasm';
import {
  Platform,
  SHELL_FRAME_SIZE,
  type Claim,
  type Commit,
  type MountedPage,
  type PageBox,
  type Position,
  type ShellFrame,
  type TransitionPhase,
} from './types';

/** How many numbers one page takes in the scratch memory, and how many pages fit. */
const PAGE_NUMBERS = 9;
const MAX_PAGES = 28;
/** How many words one box takes in the C++ struct. */
const BOX_WORDS = 12;

/** The engine together with the pages React has mounted. It says where a shell draws each of them. */
export class ViewerCore {
  /** Takes the touches, commands and frame times. */
  readonly engine: Engine;
  private readonly x: EngineExports;

  constructor(module: EngineModule, platform: Platform = Platform.IOS) {
    this.x = module.exports;
    this.engine = new Engine(module, platform);
  }

  setViewport(width: number, height: number, rtl = false): void {
    const { address } = this.engine;
    this.x.ipv_core_set_viewport(address, width, height, rtl ? 1 : 0);
  }

  /** Takes what React says about the list and the pages it has mounted, after every commit, and changes what frame() returns. With the last revision only the pages count. With another one the viewer stays with its photo wherever that is now. If the photo was not mounted at the last call, it moves as far as the nearest page that stayed, which can end at a photo beside it, or to focusIndex when no page stayed. A new jump starts at time, on the clock of the touches. */
  syncPages(commit: Commit, pages: MountedPage[], time: number): void {
    if (pages.length > MAX_PAGES) {
      throw new RangeError(
        `syncPages() takes at most ${MAX_PAGES} pages per call`
      );
    }
    const { address } = this.engine;
    const scratch = new Float64Array(
      this.x.memory.buffer,
      this.x.ipv_scratch(address),
      MAX_PAGES * PAGE_NUMBERS
    );
    pages.forEach((page, i) => {
      const { content, contentFrame: frame } = page;
      scratch.set(
        [
          page.id,
          page.index,
          content.width,
          content.height,
          page.zoomable ? 1 : 0,
          frame.x,
          frame.y,
          frame.width,
          frame.height,
        ],
        i * PAGE_NUMBERS
      );
    });
    this.x.ipv_core_sync_pages(
      address,
      commit.revision,
      commit.itemCount,
      commit.focusIndex,
      commit.jumpRevision,
      commit.jumpAnimated ? 1 : 0,
      time,
      pages.length
    );
  }

  /** Where the viewer is, when the photo or the revision is another one than in the last answer, or when the strip rests there now and did not then. Otherwise null, and without photos too. A shell asks after every syncPages and after every frame. */
  takePosition(): Position | null {
    const pointer = this.x.ipv_core_take_position(this.engine.address);
    const n = new Int32Array(this.x.memory.buffer, pointer, 4);
    if (n[0] === 0) return null;
    return { index: n[1]!, revision: n[2]!, settled: n[3]! !== 0 };
  }

  /** The last revision the viewer has taken. The index of an event counts in its list. */
  revision(): number {
    return this.x.ipv_core_revision(this.engine.address);
  }

  /** Works out the frame from where the engine is now. */
  frame(): ShellFrame {
    const pointer = this.x.ipv_core_frame(this.engine.address);
    const words = SHELL_FRAME_SIZE / 4;
    const f = new Float32Array(this.x.memory.buffer, pointer, words);
    const n = new Int32Array(this.x.memory.buffer, pointer, words);
    const pages: PageBox[] = [0, 1, 2].map((k) => {
      const w = 2 + k * BOX_WORDS;
      return {
        index: n[w]!,
        pageX: f[w + 1]!,
        bounds: {
          x: f[w + 2]!,
          y: f[w + 3]!,
          width: f[w + 4]!,
          height: f[w + 5]!,
        },
        x: f[w + 6]!,
        y: f[w + 7]!,
        scaleX: f[w + 8]!,
        scaleY: f[w + 9]!,
        cornerRadius: f[w + 10]!,
        clips: n[w + 11]! !== 0,
      };
    });
    return {
      currentIndex: n[0]!,
      pageCount: n[1]!,
      pages,
      backdropOpacity: f[38]!,
      chromeOpacity: f[39]!,
      contentOpacity: f[40]!,
      pagerPosition: f[41]!,
      scale: f[42]!,
      translateX: f[43]!,
      translateY: f[44]!,
      dismissProgress: f[45]!,
      transitionProgress: f[46]!,
      transitionPhase: n[47]! as TransitionPhase,
      claim: n[48]! as Claim,
      needsFrame: n[49]! !== 0,
    };
  }

  /** Where a page goes, for one that is on the strip now. */
  box(index: number): PageBox {
    const { pages, pageCount } = this.frame();
    const box = pages.slice(0, pageCount).find((page) => page.index === index);
    if (!box) throw new Error(`page ${index} is not on the strip`);
    return box;
  }

  destroy(): void {
    this.engine.destroy();
  }
}
