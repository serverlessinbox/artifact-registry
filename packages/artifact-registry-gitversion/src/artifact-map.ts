import * as t from 'typanion';
import type { PackedPackage } from '@jwpkg/gitversion';
import { isArtifactRouting } from '@serverlessinbox/artifact-registry';

export const isArtifactMapEntry = t.isObject({
  ...isArtifactRouting.properties,
  key: t.isString(),
});

/** The routing of one packed artifact file plus the S3 key it is uploaded to, recorded at pack time. */
export type ArtifactMapEntry = t.InferType<typeof isArtifactMapEntry>;

export const isArtifactMap = t.isDict(isArtifactMapEntry);

/** The artifact routing recorded by `pack`, keyed by packed file basename. */
export type ArtifactMap = t.InferType<typeof isArtifactMap>;

/**
 * Reads the artifact routing map a packed package carries under its `s3-artifact` plugin data.
 * Returns undefined when the package carries no artifact routing; throws a field-level error
 * naming the plugin data when the routing is malformed.
 */
export function readArtifactMap(pkg: PackedPackage): ArtifactMap | undefined {
  const raw = pkg.pluginData?.['s3-artifact'];
  if (raw === undefined) {
    return undefined;
  }
  const errors: string[] = [];
  if (!isArtifactMap(raw, { errors })) {
    throw new Error(`s3-artifact pluginData: ${errors.join('; ')}`);
  }
  return raw;
}
