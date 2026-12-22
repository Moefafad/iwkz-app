const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: [
      'docs/**',
      'design-system/**',
      'dist/**',
      '.expo/**',
      'node_modules/**',
      'coverage/**',
      'android/**',
      'ios/**',
      '__mocks__/**',
      'babel.config.js',
      'metro.config.js',
      'tailwind.config.js',
      'jest.config.js',
      'eslint.config.js',
    ],
  },
]);
