// Type augmentation only (erased at runtime); the matchers are registered below.
import type {} from '@testing-library/jest-dom/vitest';
import * as matchers from '@testing-library/jest-dom/matchers';
import { beforeEach, expect } from 'vitest';

// Register the matchers explicitly rather than through the side-effect import, which can race
// with test files that load first. Testing Library's own cleanup runs automatically because
// vitest `globals` is on.
expect.extend(matchers);

// Stored demo data must not leak from one test into the next.
beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* no storage in this environment */
  }
});
