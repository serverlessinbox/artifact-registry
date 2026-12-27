/**
 * Pins the write condition the uploader sends per key kind. A release version object is create-only:
 * dropping the `IfNoneMatch` condition would let a released version be overwritten silently, and a
 * refused create must be settled by comparing the stored SHA-256 (a 412 over different bytes must
 * fail). Pointers, channels and track copies stay rewritable, so a normal publish keeps working.
 * Only the S3 client is faked; the uploader and the key builder are real.
 */

import { createHash } from 'crypto';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { HeadObjectCommand, PutObjectCommand, S3Client, S3ServiceException } from '@aws-sdk/client-s3';
import { mockClient } from 'aws-sdk-client-mock';
import { buildArtifactKey } from '../../artifacts/artifact-key';
import { S3Uploader } from '../uploader';

const s3Mock = mockClient(S3Client);
const uploader = new S3Uploader(new S3Client({ region: 'eu-west-1' }));

const BUCKET = 'example-artifacts-eu-west-1';
const PROJECT = 'serverlessinbox';
const RELEASE_BYTES = 'released zip bytes';

const VERSION_KEY = buildArtifactKey('package', 'admin-api', { type: 'release', version: { version: '1.2.3' }, objectName: 'admin-api.zip', project: PROJECT });
const POINTER_KEY = buildArtifactKey('package', 'admin-api', { type: 'release-pointer', distTag: 'stable', project: PROJECT });
const TRACKED_POINTER_KEY = buildArtifactKey('package', 'admin-api', { type: 'release-pointer', track: 'v1', distTag: 'stable', project: PROJECT });
const CHANNEL_KEY = buildArtifactKey('package', 'admin-api', { type: 'channel', channel: 'dev', objectName: 'admin-api.zip', project: PROJECT });
const TRACK_COPY_KEY = buildArtifactKey('template', 'mailbox', { type: 'release-track', track: 'v1', objectName: 'mailbox.json', project: PROJECT });

let releaseFile: string;
let tempDirectory: string;

function sha256Base64(content: string): string {
  return createHash('sha256').update(content).digest('base64');
}

function preconditionFailed(): S3ServiceException {
  return new S3ServiceException({
    name: 'PreconditionFailed',
    $fault: 'client',
    $metadata: { httpStatusCode: 412 },
    message: 'At least one of the pre-conditions you specified did not hold',
  });
}

function lastPutInput(): PutObjectCommand['input'] {
  const calls = s3Mock.commandCalls(PutObjectCommand);
  return calls[calls.length - 1].args[0].input;
}

describe('S3Uploader writes a release version object create-only', () => {
  beforeAll(async () => {
    tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'uploader-test-'));
    releaseFile = path.join(tempDirectory, 'admin-api.zip');
    await fs.writeFile(releaseFile, RELEASE_BYTES);
  });

  afterAll(async () => {
    await fs.rm(tempDirectory, { recursive: true, force: true });
  });

  beforeEach(() => {
    s3Mock.reset();
  });

  it('first write sends a create-only condition and a SHA-256 checksum', async () => {
    s3Mock.on(PutObjectCommand).resolves({});

    await uploader.upload(BUCKET, VERSION_KEY, releaseFile);

    expect(lastPutInput()).toMatchObject({ Bucket: BUCKET, Key: VERSION_KEY, IfNoneMatch: '*', ChecksumAlgorithm: 'SHA256' });
    expect(s3Mock.commandCalls(HeadObjectCommand)).toHaveLength(0);
  });

  it('JSON version write sends the same create-only condition', async () => {
    s3Mock.on(PutObjectCommand).resolves({});

    await uploader.uploadJson(BUCKET, VERSION_KEY, { version: '1.2.3' });

    expect(lastPutInput()).toMatchObject({ Key: VERSION_KEY, IfNoneMatch: '*' });
  });

  it('a refused create over the same bytes succeeds, after comparing the stored checksum', async () => {
    s3Mock.on(PutObjectCommand).rejects(preconditionFailed());
    s3Mock.on(HeadObjectCommand).resolves({ ChecksumSHA256: sha256Base64(RELEASE_BYTES) });

    await expect(uploader.upload(BUCKET, VERSION_KEY, releaseFile)).resolves.toBeUndefined();

    expect(s3Mock.commandCalls(HeadObjectCommand)[0].args[0].input).toMatchObject({ Bucket: BUCKET, Key: VERSION_KEY, ChecksumMode: 'ENABLED' });
  });

  it('a refused create over different bytes fails and names the key', async () => {
    s3Mock.on(PutObjectCommand).rejects(preconditionFailed());
    s3Mock.on(HeadObjectCommand).resolves({ ChecksumSHA256: sha256Base64('other released bytes') });

    await expect(uploader.upload(BUCKET, VERSION_KEY, releaseFile)).rejects.toThrow(`s3://${BUCKET}/${VERSION_KEY}`);
  });

  it('a failure other than 412 is raised unchanged, with no checksum comparison', async () => {
    const denied = new S3ServiceException({
      name: 'AccessDenied',
      $fault: 'client',
      $metadata: { httpStatusCode: 403 },
      message: 'Access Denied',
    });
    s3Mock.on(PutObjectCommand).rejects(denied);

    await expect(uploader.upload(BUCKET, VERSION_KEY, releaseFile)).rejects.toBe(denied);

    expect(s3Mock.commandCalls(HeadObjectCommand)).toHaveLength(0);
  });
});

describe('S3Uploader writes other keys without a create-only condition', () => {
  beforeEach(() => {
    s3Mock.reset();
    s3Mock.on(PutObjectCommand).resolves({});
  });

  it.each([
    ['untracked pointer', POINTER_KEY],
    ['tracked pointer', TRACKED_POINTER_KEY],
    ['channel object', CHANNEL_KEY],
    ['track copy', TRACK_COPY_KEY],
  ])('%s is rewritable', async (_kind, key) => {
    await uploader.uploadJson(BUCKET, key, { version: '1.2.3' });

    expect(lastPutInput()).toMatchObject({ Key: key });
    expect(lastPutInput().IfNoneMatch).toBeUndefined();
  });
});
