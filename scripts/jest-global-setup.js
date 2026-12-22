const { execFileSync } = require('node:child_process');
const { rmSync } = require('node:fs');
const path = require('node:path');

const traces = path.join(__dirname, '../cpp/engine/build/traces');

// Builds the engine before every run so the tests cover the current sources.
module.exports = function globalSetup() {
  execFileSync('sh', [path.join(__dirname, 'build-engine-wasm.sh')], {
    stdio: 'inherit',
  });
  // Older traces would not fit an engine that has changed since.
  if (process.env.ENGINE_TRACES === '1') {
    rmSync(traces, { recursive: true, force: true });
  }
};
