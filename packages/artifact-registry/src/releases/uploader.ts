import { createHash } from 'crypto';
import * as fs from 'fs/promises';
import { HeadObjectCommand, PutObjectCommand, S3Client, S3ServiceException } from '@aws-sdk/client-s3';
import { isReleaseVersionKey } from '../artifacts/artifact-key';

/** Status S3 returns for `IfNoneMatch: '*'` when the key already holds an object. */
const PRECONDITION_FAILED_STATUS = 412;

/**
 * Writes one artifact file or JSON document to one S3 bucket through its injected client. It
 * uploads what it is given and never lists or deletes objects. A release version key is create-only:
 * a write over an object with the same SHA-256 succeeds, a write over different bytes is refused.
 */
export class S3Uploader {
  constructor(private readonly client: S3Client) {}

  async upload(bucket: string, key: string, filePath: string): Promise<void> {
    const body = await fs.readFile(filePath);
    await this.putObject(bucket, key, body);
  }

  async uploadJson(bucket: string, key: string, data: unknown): Promise<void> {
    await this.putObject(bucket, key, JSON.stringify(data), 'application/json');
  }

  private async putObject(bucket: string, key: string, body: Buffer | string, contentType?: string): Promise<void> {
    if (!isReleaseVersionKey(key)) {
      await this.client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }));
      return;
    }
    await this.createVersionObject(bucket, key, body, contentType);
  }

  private async createVersionObject(bucket: string, key: string, body: Buffer | string, contentType?: string): Promise<void> {
    try {
      await this.client.send(new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        ChecksumAlgorithm: 'SHA256',
        IfNoneMatch: '*',
      }));
    } catch (error) {
      await this.settleExistingVersion(bucket, key, body, error);
    }
  }

  /** Accepts a refused create only when the stored object holds the same bytes; any other failure is raised unchanged. */
  private async settleExistingVersion(bucket: string, key: string, body: Buffer | string, error: unknown): Promise<void> {
    if (!this.isPreconditionFailed(error)) {
      throw error;
    }
    await this.assertStoredBytesMatch(bucket, key, body);
  }

  /** A stored object without a SHA-256 checksum never matches, so it is refused rather than accepted. */
  private async assertStoredBytesMatch(bucket: string, key: string, body: Buffer | string): Promise<void> {
    const head = await this.client.send(new HeadObjectCommand({ Bucket: bucket, Key: key, ChecksumMode: 'ENABLED' }));
    const localChecksum = createHash('sha256').update(body).digest('base64');
    if (head.ChecksumSHA256 !== localChecksum) {
      throw new Error(`Refusing to overwrite released version s3://${bucket}/${key}: the stored bytes differ from the local file`);
    }
  }

  private isPreconditionFailed(error: unknown): boolean {
    return error instanceof S3ServiceException && error.$metadata.httpStatusCode === PRECONDITION_FAILED_STATUS;
  }
}
