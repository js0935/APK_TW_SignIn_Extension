import js from '@eslint/js';

const browserGlobals = {
  AbortController: 'readonly',
  Blob: 'readonly',
  clearTimeout: 'readonly',
  console: 'readonly',
  document: 'readonly',
  fetch: 'readonly',
  Intl: 'readonly',
  navigator: 'readonly',
  setTimeout: 'readonly',
  URL: 'readonly',
  window: 'readonly'
};

export default [
  {
    ignores: ['node_modules/**', 'dist/**', '*.zip']
  },
  js.configs.recommended,
  {
    files: ['background.js', 'lib/**/*.js', 'popup.js', 'options.js', 'zero-csp.js', 'login-autofill.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...browserGlobals,
        chrome: 'readonly'
      }
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      eqeqeq: ['error', 'always'],
      'prefer-const': 'error',
      'no-var': 'error'
    }
  },
  {
    files: ['popup.js', 'zero-csp.js', 'login-autofill.js'],
    languageOptions: {
      sourceType: 'script'
    }
  },
  {
    files: ['tests/**/*.js', 'scripts/**/*.mjs', 'eslint.config.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        Buffer: 'readonly',
        console: 'readonly',
        process: 'readonly',
        setTimeout: 'readonly',
        URL: 'readonly',
        URLSearchParams: 'readonly',
        fetch: 'readonly'
      }
    }
  }
];
