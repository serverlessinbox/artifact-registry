import { ListObjectVersionsCommand } from '@aws-sdk/client-s3';
import type { S3Client } from '@aws-sdk/client-s3';
import { parse as parseSemver } from 'semver';
import type { ArtifactType } from '../artifacts/artifact';
import { buildArtifactKey } from '../artifacts/artifact-key';
import { buildArtifactBucketName } from '../registry';
import type { RegistryLocation } from '../registry';
import type { TrackVersionsResult } from './load-track';

/** The region and release version of one package whose objects are listed. */
export interface ReleaseVersionPackage {
  region: string;
  version: string;
}

/** The packages to list, keyed by package name, and where they live. */
export interface ReleaseVersionIdsOptions {
  location: RegistryLocation;
  artifactType: ArtifactType;
  packages: Record<string, ReleaseVersionPackage>;
}

/**
 * Lists the S3 version IDs of the latest version of every object under the release prefix of each
 * package's version (the `buildArtifactKey` 'release' layout). Throws when a version is not valid semver.
 * `client` must reach the bucket of every region in `options.packages`: construct it with
 * `followRegionRedirects: true`.
 */
export async function loadReleaseVersionIds(client: S3Client, options: ReleaseVersionIdsOptions): Promise<TrackVersionsResult> {
  const entries = Object.entries(options.packages);

  const results = await Promise.all(
    entries.map(async ([packageName, releasePackage]) => {
      const bucket = buildArtifactBucketName(options.location, releasePackage.region);

      const parsed = parseSemver(releasePackage.version);
      if (!parsed) {
        throw new Error(`Invalid semver for package ${packageName}: "${releasePackage.version}"`);
      }

      // Listing prefix with the buildArtifactKey 'release' layout: {project}/{typePrefix}/{name}/releases/v{version}/
      const listingPrefix = buildArtifactKey(options.artifactType, packageName, {
        type: 'release',
        version: parsed,
        objectName: '',
        project: options.location.project,
      });

      // Paginate ListObjectVersionsCommand to collect latest versionIds
      const versionMap: Record<string, string> = {};
      let keyMarker: string | undefined;
      let versionIdMarker: string | undefined;

      while (true) {
        const response = await client.send(
          new ListObjectVersionsCommand({
            Bucket: bucket,
            Prefix: listingPrefix,
            KeyMarker: keyMarker,
            VersionIdMarker: versionIdMarker,
          }),
        );

        if (response.Versions) {
          for (const entry of response.Versions) {
            if (entry.IsLatest && entry.Key && entry.VersionId) {
              versionMap[entry.Key] = entry.VersionId;
            }
          }
        }

        if (!response.IsTruncated) {
          break;
        }

        keyMarker = response.NextKeyMarker;
        versionIdMarker = response.NextVersionIdMarker;
      }

      return { packageName, versionMap, resolvedVersion: parsed.version };
    }),
  );

  const mergedVersionMap: Record<string, string> = {};
  const resolvedVersions: Record<string, string> = {};

  for (const { packageName, versionMap, resolvedVersion } of results) {
    Object.assign(mergedVersionMap, versionMap);
    resolvedVersions[packageName] = resolvedVersion;
  }

  return { versionMap: mergedVersionMap, resolvedVersions };
}
