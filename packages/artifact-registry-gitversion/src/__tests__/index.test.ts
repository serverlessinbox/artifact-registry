import { readArtifactMap } from '../index';

/**
 * Pins that the package index exposes `readArtifactMap`: a well-formed routing map comes back unchanged, and
 * a malformed entry is rejected with an error naming the plugin data and the field.
 */
describe('readArtifactMap via the package index', () => {
  const targets = [{ region: 'eu-west-1', bucketName: 'b-eu-west-1' }];

  it('returns a well-formed routing map', () => {
    const map = { 'a.zip': { package: { project: 'p', artifactType: 'package', name: 'n' }, key: 'k', objectName: 'a.zip', targets } };

    expect(readArtifactMap(map)).toEqual(map);
  });

  it('rejects an entry whose project is not a string, naming the plugin data and the field', () => {
    const map = { 'a.zip': { package: { project: 5, artifactType: 'package', name: 'n' }, key: 'k', objectName: 'a.zip', targets } };

    expect(() => readArtifactMap(map)).toThrow(/s3-artifact pluginData: .*project/);
  });
});
