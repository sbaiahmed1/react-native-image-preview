import { fixupConfigRules } from '@eslint/compat';
import reactNative from '@react-native/eslint-config/flat';
import prettier from 'eslint-plugin-prettier';
import { defineConfig } from 'eslint/config';

export default defineConfig([
  {
    extends: fixupConfigRules(reactNative),
    plugins: { prettier },
    rules: {
      'react/react-in-jsx-scope': 'off',
      'prettier/prettier': [
        'error',
        {
          quoteProps: 'consistent',
          singleQuote: true,
          tabWidth: 2,
          trailingComma: 'es5',
          useTabs: false,
        },
      ],
    },
  },
  {
    ignores: ['node_modules/', 'lib/'],
  },
]);
