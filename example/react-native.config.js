const path = require('path');
const pkg = require('../package.json');

module.exports = {
  dependencies: {
    [pkg.name]: {
      root: path.join(__dirname, '..'),
      platforms: {
        // Codegen fails without explicit platform entries.
        ios: {},
        android: {},
      },
    },
  },
};
