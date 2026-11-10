import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores([
    'node_modules/',
    'dist/',
    'playwright-report/',
    'test-results/',
    'targets/*/',
    // Browser scripts of the synthetic fixture app, not kit code.
    'kit/fixtures/app/',
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  prettier,
);
