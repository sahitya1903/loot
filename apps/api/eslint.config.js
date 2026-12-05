import js from '@eslint/js'
import globals from 'globals'

export default [
  { ignores: ['node_modules/**', 'coverage/**'] },
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.node,
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
    },
  },
  // k6 runs this script in its own runtime, not Node.
  { files: ['load/k6.js'], languageOptions: { globals: { __ENV: 'readonly', __VU: 'readonly', open: 'readonly' } } },
]
