import type { PackedPackage } from '@jwpkg/gitversion';
import { readArtifactMap } from '../index';

/**
 * Pins that the package index exposes `readArtifactMap`: a well-formed routing map comes back unchanged, and
 * a malformed entry is rejected with an error naming the plugin data and the field.
 */

/** A packed package with the required fields filled and the given plugin data. */
function packedPackage(pluginData: Record<string, unknown>): PackedPackage {
  return {
    packageRelativeCwd: '.',
    tag: 'v1.0.0',
    packageName: 'p',
    version: '1.0.0',
    previousVersion: '0.9.0',
    changeLog: { version: '1.0.0', headerLine: '', body: '' },
    commits: [],
    pluginData,
  };
}

describe('readArtifactMap via the package index', () => {
  const targets = [{ region: 'eu-west-1', bucketName: 'b-eu-west-1' }];

  it('returns a well-formed routing map', () => {
    const map = { 'a.zip': { package: { project: 'p', artifactType: 'package', name: 'n' }, key: 'k', objectName: 'a.zip', targets } };

    expect(readArtifactMap(packedPackage({ 's3-artifact': map }))).toEqual(map);
  });

  it('rejects an entry whose project is not a string, naming the plugin data and the field', () => {
    const map = { 'a.zip': { package: { project: 5, artifactType: 'package', name: 'n' }, key: 'k', objectName: 'a.zip', targets } };

    expect(() => readArtifactMap(packedPackage({ 's3-artifact': map }))).toThrow(/s3-artifact pluginData: .*project/);
  });
});
