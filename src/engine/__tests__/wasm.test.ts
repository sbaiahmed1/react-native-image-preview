import { makeEngine, testModule } from './harness';
import {
  OUTPUT_SIZE,
  EVENT_SIZE,
  SHELL_FRAME_SIZE,
  TransitionPhase,
  Claim,
} from '../types';
import { readEngineSizes } from '../wasm';

describe('engine module', () => {
  it('matches the TypeScript struct layout', () => {
    expect(readEngineSizes(testModule())).toEqual({
      output: OUTPUT_SIZE,
      event: EVENT_SIZE,
      shellFrame: SHELL_FRAME_SIZE,
    });
  });

  it('starts at rest', () => {
    const t = makeEngine();
    expect(t.frame()).toBe(false);
    const out = t.out();
    expect(out.currentIndex).toBe(0);
    expect(out.transitionPhase).toBe(TransitionPhase.None);
    expect(out.claim).toBe(Claim.Undecided);
    expect(t.events).toEqual([]);
  });

  it('keeps two engines independent', () => {
    const a = makeEngine({ index: 1 });
    const b = makeEngine({ index: 3 });
    expect(a.out().currentIndex).toBe(1);
    expect(b.out().currentIndex).toBe(3);
  });
});
