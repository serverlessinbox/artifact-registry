import { loadReleasePointer } from '../index';
import * as releasePointer from '../releases/release-pointer';

/**
 * Pins that the package root exports the identical loadReleasePointer function the releases folder
 * defines. Consumers import it from the package name, so a root export that wraps or copies the
 * function would drift from the pointer validation the releases folder owns.
 */
describe('package root index exports loadReleasePointer', () => {
  it('exports the releases folder function itself', () => {
    expect(loadReleasePointer).toBe(releasePointer.loadReleasePointer);
  });
});
