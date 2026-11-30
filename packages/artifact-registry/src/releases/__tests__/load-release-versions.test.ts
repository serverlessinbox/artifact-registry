import { ListObjectVersionsCommand, S3Client } from '@aws-sdk/client-s3';
import type { ListObjectVersionsCommandInput, ListObjectVersionsCommandOutput } from '@aws-sdk/client-s3';
import { mockClient } from 'aws-sdk-client-mock';
import { loadReleaseVersionIds } from '../load-release-versions';
import type { RegistryLocation } from '../../registry';

/**
 * Pins that the version listing collects the latest version ID of every object under each package's
 * release prefix, across pages, and ignores the non-latest entries. A bad version must fail rather
 * than list a prefix that names no release.
 */

const s3Mock = mockClient(S3Client);
const client = new S3Client({ region: 'eu-west-1' });
const location: RegistryLocation = {
  bucketBase: 'example-artifacts',
  project: 'example',
  bucketOverrides: {},
};

const EDGE_PREFIX = 'example/packages/edge-pkg/releases/v1.2.3/';
const REGIONAL_PREFIX = 'example/packages/regional-pkg/releases/v2.0.0/';
const EDGE_A = `${EDGE_PREFIX}a.zip`;

/** Listing pages keyed by `{Prefix}|{KeyMarker}`; the first page of a prefix has an empty marker. */
const pages: Record<string, ListObjectVersionsCommandOutput> = {
  [`${EDGE_PREFIX}|`]: {
    $metadata: {},
    Versions: [
      { Key: EDGE_A, VersionId: 'a-new', IsLatest: true },
      { Key: EDGE_A, VersionId: 'a-old', IsLatest: false },
    ],
    IsTruncated: true,
    NextKeyMarker: EDGE_A,
    NextVersionIdMarker: 'a-old',
  },
  [`${EDGE_PREFIX}|${EDGE_A}`]: {
    $metadata: {},
    Versions: [{ Key: `${EDGE_PREFIX}b.zip`, VersionId: 'b-latest', IsLatest: true }],
    IsTruncated: false,
  },
  [`${REGIONAL_PREFIX}|`]: {
    $metadata: {},
    Versions: [{ Key: `${REGIONAL_PREFIX}c.zip`, VersionId: 'c-latest', IsLatest: true }],
    IsTruncated: false,
  },
};

describe('loadReleaseVersionIds lists the latest version of every object across pages', () => {
  beforeEach(() => {
    s3Mock.reset();
    s3Mock.on(ListObjectVersionsCommand).callsFake((input: ListObjectVersionsCommandInput) => Promise.resolve(pages[`${input.Prefix}|${input.KeyMarker ?? ''}`]));
  });

  it('returns the latest version id per key of both packages and their resolved versions', async () => {
    const result = await loadReleaseVersionIds(client, {
      location,
      artifactType: 'package',
      packages: {
        'edge-pkg': { region: 'us-east-1', version: '1.2.3' },
        'regional-pkg': { region: 'eu-west-1', version: '2.0.0' },
      },
    });

    expect(result).toEqual({
      versionMap: {
        [EDGE_A]: 'a-new',
        [`${EDGE_PREFIX}b.zip`]: 'b-latest',
        [`${REGIONAL_PREFIX}c.zip`]: 'c-latest',
      },
      resolvedVersions: { 'edge-pkg': '1.2.3', 'regional-pkg': '2.0.0' },
    });
  });

  it('throws naming the package when a version is not valid semver', async () => {
    await expect(loadReleaseVersionIds(client, {
      location,
      artifactType: 'package',
      packages: { 'bad-pkg': { region: 'eu-west-1', version: 'not-semver' } },
    })).rejects.toThrow('Invalid semver for package bad-pkg: "not-semver"');
  });
});
