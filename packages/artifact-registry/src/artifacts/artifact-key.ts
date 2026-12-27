import type { SemVer } from 'semver';
import type { ArtifactType } from './artifact';
import type { S3ArtifactEntry, S3WorkspaceConfig } from './workspace-config';

export type { ArtifactType };

/** Parts of a release pointer key: the leading key segment, and optionally the track scope and the release line. */
export interface ReleasePointerKeyOptions {
  project: string;
  track?: string;
  distTag?: string;
}

/** A spec for building an S3 key for a release artifact with a specific version and object name. */
interface ReleaseKeySpec {
  type: 'release';
  version: Pick<SemVer, 'version'>;
  objectName: string;
  project: string;
}

/** A spec for building an S3 key for a channel artifact with a specific channel and object name. */
interface ChannelKeySpec {
  type: 'channel';
  channel: string;
  objectName: string;
  project: string;
}

/** A spec for building an S3 key prefix for a channel. */
interface ChannelPrefixKeySpec {
  type: 'channel-prefix';
  channel: string;
  project: string;
}

/**
 * A spec for building an S3 key for a release pointer file: track-scoped (e.g. `{project}/{typePrefix}/{name}/releases/{track}/{distTag}.json`)
 * or global without track (e.g. `{project}/{typePrefix}/{name}/releases/{distTag}.json`).
 * `distTag` names the release line (`stable`, or a prerelease label such as `beta`); `track` is a `v{major}` or `v{major}.{minor}` line.
 */
interface ReleasePointerKeySpec extends ReleasePointerKeyOptions {
  type: 'release-pointer';
}

/** A spec for building an S3 key for a release track artifact with a specific track and object name. */
interface ReleaseTrackKeySpec {
  type: 'release-track';
  track: string;
  objectName: string;
  project: string;
}

/** A spec for building an S3 key template with literal `{version}` and `{objectName}` token placeholders instead of concrete values. */
interface ReleaseTemplateKeySpec {
  type: 'release-template';
  project: string;
}

/**
 * Which kind of S3 key `buildArtifactKey` builds. Each variant carries the `project` that leads the key.
 */
export type ArtifactKeySpec =
  | ReleaseKeySpec
  | ChannelKeySpec
  | ChannelPrefixKeySpec
  | ReleasePointerKeySpec
  | ReleaseTrackKeySpec
  | ReleaseTemplateKeySpec;

const ARTIFACT_TYPE_PREFIX: Record<ArtifactType, string> = {
  package: 'packages',
  template: 'templates',
};

/** Literal tokens that the 'release-template' key spec emits in place of the version and the object name. */
export const VERSION_PLACEHOLDER = '{version}';
export const OBJECT_NAME_PLACEHOLDER = '{objectName}';

/** Default distTag (release line) for the unified pointer spec. */
export const DEFAULT_DIST_TAG = 'stable';

/**
 * Build the S3 key for a release pointer file.
 * Pointer: `{project}/{typePrefix}/{name}/releases/{track}/{distTag}.json` (track-scoped)
 *          or `{project}/{typePrefix}/{name}/releases/{distTag}.json` (global, no track).
 */
export function buildReleasePointerKey(
  artifactType: ArtifactType,
  name: string,
  opts: ReleasePointerKeyOptions,
): string {
  const typePrefix = ARTIFACT_TYPE_PREFIX[artifactType];
  const base = `${typePrefix}/${name}`;
  const { project, track } = opts;
  const distTag = opts.distTag ?? DEFAULT_DIST_TAG;

  if (track) {
    return `${project}/${base}/releases/${track}/${distTag}.json`;
  }
  return `${project}/${base}/releases/${distTag}.json`;
}

/**
 * Build the S3 key for an artifact of the given type and name, in the layout the `spec` selects.
 * Every writer and reader of these objects builds keys here, so a change to a layout changes where
 * existing objects are looked up.
 */
export function buildArtifactKey(
  artifactType: ArtifactType,
  name: string,
  spec: ArtifactKeySpec,
): string {
  const prefix = ARTIFACT_TYPE_PREFIX[artifactType];
  const base = `${prefix}/${name}`;
  switch (spec.type) {
    case 'release': {
      return `${spec.project}/${base}/releases/v${spec.version.version}/${spec.objectName}`;
    }
    case 'channel': {
      return `${spec.project}/${base}/channels/${spec.channel}/${spec.objectName}`;
    }
    case 'channel-prefix': {
      return `${spec.project}/${base}/channels/${spec.channel}/`;
    }
    case 'release-pointer': {
      return buildReleasePointerKey(artifactType, name, {
        track: spec.track,
        distTag: spec.distTag,
        project: spec.project,
      });
    }
    case 'release-track': {
      return `${spec.project}/${base}/releases/${spec.track}/${spec.objectName}`;
    }
    case 'release-template': {
      return `${spec.project}/${base}/releases/v${VERSION_PLACEHOLDER}/${OBJECT_NAME_PLACEHOLDER}`;
    }
  }
}

/**
 * True for a key that `buildArtifactKey` builds with the `release` spec: `releases/v{version}/{objectName}`
 * with a full semver version. Track segments (`v1`, `v1.2`) and pointer files (`{distTag}.json`) do not match.
 */
export function isReleaseVersionKey(key: string): boolean {
  return RELEASE_VERSION_KEY_PATTERN.test(key);
}

const RELEASE_VERSION_KEY_PATTERN = /\/releases\/v\d+\.\d+\.\d+[^/]*\/[^/]+$/;

/** The artifact entry of the workspace config whose `objectName` matches, or undefined when none does. */
export function selectArtifact(
  config: S3WorkspaceConfig,
  objectName: string,
): S3ArtifactEntry | undefined {
  return config.artifacts.find(a => a.objectName === objectName);
}
