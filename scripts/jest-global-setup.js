const { execFileSync } = require('node:child_process');
const path = require('node:path');

// Builds the engine before every run so the tests cover the current sources.
module.exports = function globalSetup() {
  execFileSync('sh', [path.join(__dirname, 'build-engine-wasm.sh')], {
    stdio: 'inherit',
  });
};
