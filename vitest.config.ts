import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/tests/**/*.test.ts', 'shared/*/tests/**/*.test.ts', 'scripts/tests/**/*.test.ts'],
    env: {
      // Importing `electron` downloads it when it is missing; the tests need only its types and stand-ins.
      ELECTRON_OVERRIDE_DIST_PATH: join(tmpdir(), 'sentinel-vitest-no-electron'),
      SENTINEL_DATA: join(tmpdir(), 'sentinel-vitest-data'),
      SENTINEL_PRIVATE: join(tmpdir(), 'sentinel-vitest-no-private'),
    },
  },
});
