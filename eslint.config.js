import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/dist-contract/**',
      '**/coverage/**',
      '**/node_modules/**',
      // Generated/copied Capacitor web assets and Gradle build outputs. Native
      // sources are Java/XML/Gradle, which ESLint does not lint; only the
      // generated web copy and build folders are excluded here.
      'apps/client/android/app/src/main/assets/**',
      'apps/client/android/.gradle/**',
      'apps/client/android/**/build/**',
      'apps/client/android/capacitor-cordova-android-plugins/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.browser,
    },
  },
  {
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.node,
        ...globals.browser,
      },
    },
  },
  {
    files: ['packages/storage/browser/*.mjs'],
    languageOptions: {
      globals: globals.node,
    },
  },
);
