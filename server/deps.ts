// Production wiring: reads the environment and builds the real services. Nothing else in server/ reads
// process.env or imports the AWS SDKs, so the routes stay testable with fakes.
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@aws-amplifygen3/backend-client-js';
import { fromNodeProviderChain } from '@aws-sdk/credential-providers';
import { createAuthenticator } from './auth';
import { createBedrockModelCall } from './bedrock';
import { loadConfig } from './config';
import { createS3Storage } from './s3';
import { createPostgrestStore } from './store/postgrestStore';
import type { Deps, ModelCall } from './types';

export function createDeps(env: Record<string, string | undefined> = process.env): Deps {
  const config = loadConfig(env);
  // service_role: a SigV4-signed client with no key. Locally it signs with placeholder credentials.
  const backend = createClient(config.AMPLIFY_BACKEND_URL, { awsCredentialsProvider: fromNodeProviderChain() });
  let modelCall: ModelCall | null = null;
  return {
    config,
    authenticate: createAuthenticator(config),
    store: createPostgrestStore(backend),
    storage: config.BUCKET_NAME && config.BUCKET_REGION ? createS3Storage({ bucket: config.BUCKET_NAME, region: config.BUCKET_REGION }) : null,
    // Lazy and memoised: in rules mode this is never called, so no Bedrock client is ever built.
    createModelCall: () => (modelCall ??= createBedrockModelCall(config)),
    now: () => new Date(),
    randomUuid: () => randomUUID(),
    randomToken: () => randomBytes(32).toString('base64url'),
  };
}
