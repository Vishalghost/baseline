// The real S3 helper: presigned PUT and GET URLs, HEAD, DELETE and list for one bucket.
// Credentials come from the runtime's role (the `s3` integration adds least-privilege statements for the
// bucket to each deployment's session policy), so no access key appears anywhere.
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { ObjectStorage } from './types';

export function createS3Storage(opts: { bucket: string; region: string; now?: () => Date; client?: S3Client }): ObjectStorage {
  // WHEN_REQUIRED: the SDK's default (WHEN_SUPPORTED) bakes the CRC32 of an EMPTY body into a presigned PUT URL,
  // so S3 would reject every real upload with a checksum mismatch. With WHEN_REQUIRED the URL carries no checksum.
  const client =
    opts.client ??
    new S3Client({ region: opts.region, requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED' });
  const now = opts.now ?? (() => new Date());
  const expiry = (seconds: number) => new Date(now().getTime() + seconds * 1000).toISOString();

  return {
    async presignPut({ key, contentType, contentLength, expiresInSeconds }) {
      const command = new PutObjectCommand({
        Bucket: opts.bucket,
        Key: key,
        ContentType: contentType,
        // S3 refuses a PUT of any other length: this is what makes the size limit real.
        ContentLength: contentLength,
        // Write-once: S3 refuses to replace an object that exists, so sealed evidence cannot be overwritten.
        IfNoneMatch: '*',
      });
      const url = await getSignedUrl(client, command, {
        expiresIn: expiresInSeconds,
        signableHeaders: new Set(['content-type', 'content-length', 'if-none-match']),
      });
      const headers = { 'Content-Type': contentType, 'Content-Length': String(contentLength), 'If-None-Match': '*' };
      return { url, expiresAt: expiry(expiresInSeconds), headers };
    },

    async presignGet({ key, expiresInSeconds }) {
      const url = await getSignedUrl(client, new GetObjectCommand({ Bucket: opts.bucket, Key: key }), { expiresIn: expiresInSeconds });
      return { url, expiresAt: expiry(expiresInSeconds) };
    },

    async head(key) {
      try {
        const out = await client.send(new HeadObjectCommand({ Bucket: opts.bucket, Key: key }));
        return { size: out.ContentLength ?? 0 };
      } catch (e) {
        const name = (e as { name?: string }).name;
        if (name === 'NotFound' || name === 'NoSuchKey') return null;
        throw e;
      }
    },

    async remove(key) {
      await client.send(new DeleteObjectCommand({ Bucket: opts.bucket, Key: key }));
    },

    async list(prefix) {
      const keys: string[] = [];
      let token: string | undefined;
      do {
        const out = await client.send(new ListObjectsV2Command({ Bucket: opts.bucket, Prefix: prefix, ContinuationToken: token }));
        for (const o of out.Contents ?? []) if (o.Key) keys.push(o.Key);
        token = out.IsTruncated ? out.NextContinuationToken : undefined;
      } while (token);
      return keys;
    },
  };
}
