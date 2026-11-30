/** The release pointer at the given S3 location is missing or cannot be read (S3 NoSuchKey or AccessDenied). */
export class ReleasePointerNotFoundError extends Error {
  constructor(source: string) {
    super(`${source}: missing or not readable`);
    this.name = 'ReleasePointerNotFoundError';
  }
}
