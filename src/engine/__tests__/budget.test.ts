import { statSync } from 'node:fs';
import { makeEngine } from './harness';

describe('budgets', () => {
  it('keeps the WebAssembly build under 128 KB', () => {
    expect(statSync('cpp/engine/build/wasm/engine.wasm').size).toBeLessThan(
      128 * 1024
    );
  });

  it('steps 10000 pinch frames, harness included, in under a second', () => {
    const t = makeEngine();
    const start = performance.now();
    t.pinch([195, 422], 100, 300, 83_333, { release: false, hz: 120 });
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
