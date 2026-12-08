import type { PackedPackage } from '@jwpkg/gitversion';
import { readArtifactMap } from '../artifact-map';

/**
 * Pins that `readArtifactMap` reads the routing a packed package carries under `s3-artifact`: it returns a
 * well-formed map unchanged, answers undefined when there is no routing, and rejects a malformed entry with
 * an error naming the plugin data and the field, instead of passing it on to an upload.
 */

/** A packed package with the required fields filled and the given plugin data, if any. */
function packedPackage(pluginData?: Record<string, unknown>): PackedPackage {
  return {
    packageRelativeCwd: '.',
    tag: 'v1.0.0',
    packageName: 'p',
    version: '1.0.0',
    previousVersion: '0.9.0',
    changeLog: { version: '1.0.0', headerLine: '', body: '' },
    commits: [],
    ...(pluginData === undefined ? {} : { pluginData }),
  };
}

describe('readArtifactMap', () => {
  const targets = [{ region: 'eu-west-1', bucketName: 'b-eu-west-1' }];

  it('returns a well-formed routing map unchanged', () => {
    const map = { 'a.zip': { package: { project: 'p', artifactType: 'package', name: 'n' }, key: 'k', objectName: 'a.zip', targets } };

    expect(readArtifactMap(packedPackage({ 's3-artifact': map }))).toEqual(map);
  });

  it('answers undefined when the package has no plugin data', () => {
    expect(readArtifactMap(packedPackage())).toBeUndefined();
  });

  it('answers undefined when the plugin data has no s3-artifact key', () => {
    expect(readArtifactMap(packedPackage({ 'other-plugin': {} }))).toBeUndefined();
  });

  it('rejects an entry whose project is not a string, naming the plugin data and the field', () => {
    const map = { 'a.zip': { package: { project: 5, artifactType: 'package', name: 'n' }, key: 'k', objectName: 'a.zip', targets } };

    expect(() => readArtifactMap(packedPackage({ 's3-artifact': map }))).toThrow(/s3-artifact pluginData: .*project/);
  });

  it('rejects an entry whose target has no bucketName, naming the plugin data and the field', () => {
    const map = { 'a.zip': { package: { project: 'p', artifactType: 'package', name: 'n' }, key: 'k', objectName: 'a.zip', targets: [{ region: 'eu-west-1' }] } };

    expect(() => readArtifactMap(packedPackage({ 's3-artifact': map }))).toThrow(/s3-artifact pluginData: .*bucketName/);
  });
});
