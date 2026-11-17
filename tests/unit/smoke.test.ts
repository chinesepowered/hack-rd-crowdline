import { describe, expect, it } from 'vitest';
import { APP_NAME } from '../../src/shared/version';

describe('smoke', () => {
  it('names the app', () => {
    expect(APP_NAME).toBe('Crowd Line');
  });
});
